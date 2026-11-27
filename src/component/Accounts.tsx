import './styles/Accounts.css'
import { useSelector } from 'react-redux';
import * as img_lib from '../img/index'
import { useState } from 'react';
import { useDispatch } from 'react-redux';
import {vaultRequest} from '../security/client';
import {applyVaultStatus,clearVaultUI} from '../security/uiSession';
import { changePage } from '../redux/slices/pageSlice';
import UiIcon from './UiIcon';

const listPages = ['token-page', 'earn-page', 'activity-page', 'swap-page', 'add-wallet-page'];

function Accounts() {
    const [showAccs, setShowAccs] = useState(false);
    const [editIndex, setEditIndex] = useState(-1);
    const pageCurrent = useSelector((state: any) => state.page.value);
    const wallets = useSelector((state: any) => state.wallets.value);
    const indexWallet = useSelector((state: any) => state.wallets.indexWallet);
    const dispatch = useDispatch();const networkBusy=useSelector((s:any)=>Object.keys(s.chain.locks).length>0);

    const [error,setError]=useState('');
    const [busy,setBusy]=useState(false);
    async function update(method:string,id:string){setBusy(true);setError('');try{applyVaultStatus(await vaultRequest(method,{id}));}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}}
    const removeWallet=(index:number)=>()=>{
        if(busy)return;
        if(!window.confirm('Remove this wallet from this device? You need its recovery phrase to restore it.'))return;
        void update('removeWallet',wallets[index].id);
    };

    return (
        <>
            {listPages.includes(pageCurrent) &&
                <button type='button' className='wrap-user-logo' disabled={networkBusy} aria-label='Manage wallets' onClick={() => setShowAccs(true)}>
                    <UiIcon name='user' />
                </button>
            }

            {showAccs &&
                <div className='wrap-accounts' role='dialog' aria-label='Manage wallets' aria-modal='true'>
                    <button type='button' className='back-button back-control' aria-label='Close wallets' onClick={() => setShowAccs(false)}><UiIcon name='back' /></button>
                    <div className='overlay-title'>Wallets</div><p role='status'>{error}</p>
                    <div className='accounts-list'>
                        {wallets.map((item: any, index: number) => (
                            <div className='account-item' key={index}>
                                <div className='account-item-col-1'>
                                    <div className='wallet-index'>{'Wallet ' + (index + 1).toString()}</div>
                                    <div className='account-name'>{item.name}</div>
                                </div>
                                <div className='wrap-end'>
                                    {indexWallet === index &&
                                        <div className='selected-icon'>Selected</div>
                                    }
                                    <div className='wrap-edit-options' onClick={() => setEditIndex(index === editIndex ? -1 : index)}>
                                        {editIndex === index &&
                                            <div className='edit-options'>
                                                <div className='edit-option'
                                                    onClick={() => {
                                                        if(indexWallet!==index&&!busy)void update('selectWallet',item.id);
                                                    }}
                                                >
                                                    Choose wallet
                                                </div>
                                                <div className='edit-option'>
                                                    View Secret Phase
                                                </div>
                                                <div className='edit-option'>
                                                    Change Wallet Name
                                                </div>
                                                <div className='edit-option'
                                                    onClick={removeWallet(index)}
                                                >
                                                    Remove wallet
                                                </div>
                                            </div>
                                        }
                                        <img className='edit-icon' src={img_lib.dot3} />
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                    <button type='button' className='bw-secondary' disabled={busy} onClick={async()=>{await vaultRequest('lock');clearVaultUI();setShowAccs(false);}}>Lock wallet</button>
                    <button type='button' disabled={busy} className='add-wallet-button' onClick={() => { setShowAccs(false); dispatch(changePage('add-wallet-page')); }}>Add Wallet</button>
                </div>
            }
        </>
    );
}

export default Accounts;
