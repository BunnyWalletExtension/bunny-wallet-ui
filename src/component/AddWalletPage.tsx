import './styles/AddWalletPage.css'
import { useEffect, useState } from 'react';
import * as bip39 from 'bip39';
import UiIcon from './UiIcon';
import {vaultRequest} from '../security/client';
import {applyVaultStatus} from '../security/uiSession';
import { useDispatch, useSelector } from 'react-redux';
import { changePage } from '../redux/slices/pageSlice';

const array = {
    3: Array.from({ length: 3 }, (_, i) => i + 1),
    6: Array.from({ length: 6 }, (_, i) => i + 1),
    4: Array.from({ length: 4 }, (_, i) => i + 1),
};

function AddWalletPage() {
    const [saving,setSaving]=useState(false);
    const [step, setStep] = useState(0);
    const [mnemonicLength, setMnemonicLength] = useState(12);
    const [mnemonic, setMnemonic] = useState('');
    const indexWallet=useSelector((state:any)=>state.wallets.indexWallet);
    const dispatch = useDispatch();

    useEffect(() => {
    }, []);

    useEffect(() => {
    }, [step]);

    const clickBack = () => {
        if (step === 0) {
            dispatch(changePage('token-page'));
        } else {
            setStep(step - 1);
        }
    }

    const changeMnemonicLength = (length: number) => {
        setMnemonicLength(length);
        const mnemonicChars = document.querySelectorAll('.mnemonic-char');
        mnemonicChars.forEach((el) => {
            (el as HTMLInputElement).value = '';
        });
    }

    const pasteWords = (paste: string, index: number) => {
        const words = paste.split(' ');
        words.map((word, i) => {
            const el = document.querySelector(`.mnemonic-char.tt-${index + i}`) as HTMLInputElement;
            if (el) {
                el.value = word;
            }
        });
    }

    const onPasteMnemonic = (e: React.ClipboardEvent<HTMLInputElement>, index: number) => {
        e.preventDefault();
        const paste = e.clipboardData.getData('text');
        pasteWords(paste, index);
    }

    const notify = (message: string, color: string) => {
        const el = document.querySelector('.notification') as HTMLDivElement;
        if (el) {
            el.textContent = message;
            el.style.color = color;
            el.style.opacity = '1';
            setTimeout(() => {
                el.style.opacity = '0';
            }, 3000);
        }
    }

    const generateMnemonic = () => {
        const mnemonic = bip39.generateMnemonic(mnemonicLength === 12 ? 128 : 256);
        pasteWords(mnemonic, 1);
        notify('Recovery phrase generated. Back it up offline.', '#87F422');
    }

    const onClickNext = () => {
        let mnemonicWords = '';
        const mnemonicChars = document.querySelectorAll('.mnemonic-char');
        mnemonicChars.forEach((el) => {
            mnemonicWords += (el as HTMLInputElement).value + ' ';
        });
        if (bip39.validateMnemonic(mnemonicWords.trim())) {
            setMnemonic(mnemonicWords.trim());
            setStep(step + 1);
        } else {
            notify('Invalid mnemonic', 'red');
        }
    }

    const createNewWallet = () => {
        if(saving)return;
        const nameInput = document.querySelector('.name-wallet-input') as HTMLInputElement;
        const walletName = nameInput.value.trim();
        if (walletName === '') {
            console.log('Please enter a wallet name');
            notify('Please enter a wallet name', 'red');
            return;
        }

        setSaving(true);
        vaultRequest('addWallet',{name:walletName,mnemonic}).then(status=>{
            setMnemonic('');
            document.querySelectorAll<HTMLInputElement>('.mnemonic-char').forEach(el=>{el.value='';});
            applyVaultStatus(status);
        }).catch(error=>notify(error.message,'red')).finally(()=>setSaving(false));
    }

    return (
        <div className='add-wallet-page'>
            {/* {step === '0' &&
                <div className={`add-wallet-${step}`}>
                    <div className='wrap-create-wallet-button'>
                        <button className='create-wallet-button'
                            onClick={() => { setStep('create-wallet'); }}
                        >
                            Create a new wallet
                        </button>
                    </div>
                    <div className='wrap-import-mnemonic-button'>
                        <button className='import-mnemonic-button'
                            onClick={() => { setStep('import-mnemonic') }}
                        >
                            Import From Mnemonic
                        </button>
                    </div>
                </div>
            }
            {step === 'create-wallet' &&
                <div className='create-wallet'>
                </div>
            } */}
            {(indexWallet !== -1 || step > 0) && <button type='button' className='back-button back-control' aria-label='Go back' onClick={clickBack}><UiIcon name='back' /></button>}
            {step === 0 &&
                <div className='import-mnemonic'>
                    <div className='import-mnemonic-title'>Set up your wallet</div>
                    <div className='change-length'>
                        <button type='button' className='length-12' aria-pressed={mnemonicLength === 12} onClick={() => changeMnemonicLength(12)}
                            style={{
                                backgroundColor: mnemonicLength === 12 ? '#2f2f2f' : '#010101',
                                color: mnemonicLength === 12 ? '#87F422' : '#8D8B84'
                            }}
                        >
                            12 words
                        </button>
                        <button type='button' className='length-24' aria-pressed={mnemonicLength === 24} onClick={() => changeMnemonicLength(24)}
                            style={{
                                backgroundColor: mnemonicLength === 24 ? '#2f2f2f' : '#010101',
                                color: mnemonicLength === 24 ? '#87F422' : '#8D8B84'
                            }}
                        >
                            24 words
                        </button>
                    </div>
                    <div className={`mnemonic-grid ${mnemonicLength === 24 ? 'mnemonic-grid-24' : ''}`}>
                        {(array as any)[mnemonicLength / 4].flatMap((item1: number) =>
                            array[4].map((item2) => {
                                const wordIndex = (item1 - 1) * 4 + item2;
                                return (
                                    <div className='mnemonic-field' key={wordIndex}>
                                        <label className='mnemonic-char-index' htmlFor={`mnemonic-word-${wordIndex}`}>{String(wordIndex).padStart(2, '0')}</label>
                                        <input
                                            id={`mnemonic-word-${wordIndex}`}
                                            className={`mnemonic-char tt-${wordIndex}`}
                                            type='password'
                                            autoComplete='off'
                                            aria-label={`Recovery phrase word ${wordIndex}`}
                                            onFocus={(event) => { event.currentTarget.type = 'text'; }}
                                            onBlur={(event) => { event.currentTarget.type = 'password'; }}
                                            onPaste={(e) => onPasteMnemonic(e, wordIndex)}
                                        />
                                    </div>
                                );
                            })
                        )}
                    </div>
                    <div className='notification'
                        style={{
                            top: step === 0 ? (mnemonicLength === 12 ? '300px' : '400px') : '260px',
                            opacity: 0,
                        }}
                    >
                    </div>
                    <button type='button' className='next-button'
                        style={{
                            position: 'fixed',
                            top: mnemonicLength === 12 ? '330px' : '430px',
                            left: '25px',
                        }}
                        onClick={onClickNext}
                    >
                        Next
                    </button>
                    <button type='button' className='gen-mnemonic-button'
                        style={{
                            position: 'fixed',
                            top: mnemonicLength === 12 ? '390px' : '490px',
                            left: '25px',
                        }}
                        onClick={generateMnemonic}
                    >
                        Generate Mnemonic
                    </button>
                </div>
            }
            {step === 1 &&
                <div className='create-name-wallet'>
                    <label className='create-name-wallet-title' htmlFor='wallet-name'>Wallet name</label>
                    <input id='wallet-name' className='name-wallet-input' type='text' placeholder="Your wallet's name" />
                    <button type='button' className='create-name-wallet-button' disabled={saving} onClick={createNewWallet}>
                        Create Wallet
                    </button>
                </div>
            }
        </div>
    )
}

export default AddWalletPage;
