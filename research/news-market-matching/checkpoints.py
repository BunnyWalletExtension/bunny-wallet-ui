"""Pinned embedding checkpoints and downloads for reproducible offline retrieval."""
import argparse
import concurrent.futures
import hashlib
import json
import subprocess
from pathlib import Path

from collect import DATA


MODELS = {
    'R': ('sentence-transformers/msmarco-roberta-base-ance-firstp',
          'ff271583209552b908399e7059ac79a2d88dccc3', 768, False),
    'G': ('ibm-granite/granite-embedding-english-r2',
          '47ea694b257b703fee9253d75c2b1f2985180498', 768, True),
    'M': ('BAAI/bge-m3', '5617a9f61b028005a4858fdac845db406aefb181', 1024, True),
}
DEFAULT_CHECKPOINTS = DATA.parent / 'checkpoints'
WEIGHT_HASHES = {
    'R': {'model.safetensors': '9516a4d87667ff6f2d553b6c6d48bcd29324c6662464a30a4551d6a6ce07acbd',
          '2_Dense/model.safetensors': '24fdf9fa3f6012a6709c145d314064dc6dbac704ff6bec0c4a8e604bb6053c66'},
    'G': {'model.safetensors': '23bd9625b32680f180703408ed9d8d7b3a9c1efe4c950111e3ae9d9695b21b29'},
    'M': {'pytorch_model.bin': 'b5e0ce3470abf5ef3831aa1bd5553b486803e83251590ab7ff35a117cf6aad38'},
}


def check_weights(code, folder):
    for name, expected in WEIGHT_HASHES[code].items():
        hasher = hashlib.sha256()
        with (folder / name).open('rb') as stream:
            for chunk in iter(lambda: stream.read(4 * 1024**2), b''):
                hasher.update(chunk)
        if hasher.hexdigest() != expected:
            raise ValueError(f'Checksum mismatch in {folder / name}')
    return WEIGHT_HASHES[code]


def download(code, root):
    repo, revision, _, _ = MODELS[code]
    base = f'https://huggingface.co/{repo}'
    dest = root / revision
    dest.mkdir(parents=True, exist_ok=True)
    curl = ['curl', '-q', '-fLsS', '--proto', '=https', '--retry', '2']
    metadata = json.loads(subprocess.check_output(
        curl + ['--max-time', '30', f'https://huggingface.co/api/models/{repo}/revision/{revision}']))
    if metadata['sha'] != revision:
        raise ValueError(f'Revision mismatch for {repo}')
    allowed = {
        'modules.json', 'config.json', 'config_sentence_transformers.json',
        'sentence_bert_config.json', '1_Pooling/config.json', 'tokenizer.json',
        'tokenizer_config.json', 'special_tokens_map.json', 'vocab.json', 'merges.txt',
        'sentencepiece.bpe.model',
    }
    weight = 'pytorch_model.bin' if code == 'M' else 'model.safetensors'
    files = []
    for entry in metadata['siblings']:
        filename = entry['rfilename']
        if filename in allowed or filename == weight or filename.startswith(('2_Dense/', '3_LayerNorm/')):
            files.append(filename)
    if not {weight, 'modules.json', 'config.json', 'tokenizer.json'} <= set(files):
        raise ValueError(f'Incomplete checkpoint listing for {repo}')

    def save(filename):
        path = dest / filename
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.is_file() and path.stat().st_size:
            return
        temporary = path.with_suffix(path.suffix + '.part')
        url = f'{base}/resolve/{revision}/{filename}'
        command = curl + ['--max-time', '900', '-o', str(temporary)]
        if temporary.is_file() and temporary.stat().st_size:
            command += ['--continue-at', '-']
        subprocess.run(command + [url], check=True)
        temporary.replace(path)

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(save, files))
    check_weights(code, dest)
    (dest / 'download.json').write_text(json.dumps({'repo': repo, 'revision': revision, 'files': files}) + '\n')
    print(f'{code} {repo} {revision} · {len(files)} files', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('models', nargs='+', choices=MODELS)
    parser.add_argument('--checkpoints', type=Path, default=DEFAULT_CHECKPOINTS)
    args = parser.parse_args()
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(lambda code: download(code, args.checkpoints), dict.fromkeys(args.models)))
