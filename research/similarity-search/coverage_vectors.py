"""Encode public title-only inputs once for all S3 coverage comparisons."""
from datetime import datetime, timezone
import sys
import numpy as np

from dataset import V2, frozen, digest
from discover_shadow import encoder, REVISION
from collect import write_json
from retrieve import document_text


def titles(docs, queries):
    return [document_text(dict(title=d['title'], text='')) for d in docs.values()] + [
        q['text'] for q in queries]


def main():
    docs, queries, *_, hashes = frozen()
    texts = titles(docs, queries)
    folder = V2.parent/'similarity-search'/datetime.now(timezone.utc).strftime('coverage-%Y%m%dT%H%M%S.%fZ')
    folder.mkdir(parents=True)
    print(folder, file=sys.stderr, flush=True)
    encode = encoder('cpu')
    blocks = []
    for i in range(0, len(texts), 1024):
        blocks.append(encode(texts[i:i+1024]))
        print(i+len(blocks[-1]), file=sys.stderr, flush=True)
    path = folder/'titles.npy'
    np.save(path, np.vstack(blocks))
    write_json(folder/'inputs.json', dict(dataset=hashes, revision=REVISION, device='cpu',
               batch=64, limit=128, texts=digest('\n'.join(texts).encode()), vectors=digest(path.read_bytes())))
    print(folder)


if __name__ == '__main__':
    main()
