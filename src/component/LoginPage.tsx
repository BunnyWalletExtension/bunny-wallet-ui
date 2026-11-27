import "./styles/LoginPage.css";
import { useEffect, useState } from "react";
import {INVALID_CREDENTIALS} from "../functions/auth";
import {vaultRequest} from "../security/client";
import {applyVaultStatus} from "../security/uiSession";
import BunnyMascot from "./BunnyMascot";

function LoginPage() {
	const [signedUp, setSignedUp] = useState(false);
	const [passwordVisible, setPasswordVisible] = useState(false);
	const [formMessage, setFormMessage] = useState("");

	const [ready, setReady] = useState(false);
	const [busy, setBusy] = useState(false);
	const [storageAvailable, setStorageAvailable] = useState(false);
	const [damaged, setDamaged] = useState(false);

	useEffect(() => {
		let active = true;
        vaultRequest().then(data=>{
            if(!active)return;
            setStorageAvailable(true);setSignedUp(data.credentialState!=='new');
            setDamaged(data.credentialState==='damaged');
            if(data.credentialState==='damaged')setFormMessage(INVALID_CREDENTIALS);
        }).catch(e=>{if(active)setFormMessage(e.message);}).finally(()=>{if(active)setReady(true);});
		return () => { active = false; };
	}, []);

	const submit = async (event: React.FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (busy || !ready || damaged) return;
		const form = event.currentTarget;
		const fields = new FormData(form);
		const password = String(fields.get('password') || '');
		setBusy(true);
		setFormMessage('');
		try {
			if (signedUp) {
				const status=await vaultRequest('unlock',{password});
                form.reset();applyVaultStatus(status);
			} else {
				await vaultRequest('create',{password,confirmation:String(fields.get('confirmation')||'')});
				form.reset();
				setSignedUp(true);
				setPasswordVisible(false);
				setFormMessage('Account created. Enter the same password to unlock.');
			}
		} catch (error) {
            // A vault write may have completed before a later storage check failed.
            // Recover through Unlock instead of inviting another account creation.
            if(!signedUp){
                try {
                    const saved=await vaultRequest();
                    if(saved.credentialState==='ready'){
                        form.reset();setSignedUp(true);setPasswordVisible(false);
                        setFormMessage('An account is saved on this device. Unlock with its password to continue.');
                        return;
                    }
                } catch { /* Preserve the original storage error below. */ }
            }
			setFormMessage(error instanceof Error ? error.message : 'Could not unlock. Please try again.');
		} finally { setBusy(false); }
	};

    const reset=async()=>{
        if(busy||!window.confirm('Reset BunnyWalletUI? This permanently removes all local wallets, vault and settings. You need your recovery phrase to restore old wallets.'))return;
        setBusy(true);setFormMessage('');
        try{
            await vaultRequest('reset',{confirmation:'RESET BUNNY WALLET'});
            setSignedUp(false);setDamaged(false);setPasswordVisible(false);
            document.querySelectorAll<HTMLInputElement>('.login-form input').forEach(input=>{input.value='';});
            setFormMessage('Local data reset. Create a new account to start again.');
        }catch(e){setFormMessage(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
    };
	return (
		<div className="login-page">
			<BunnyMascot className="bunny-login-friend"/>
			<div className="login-eyebrow">Your wallet, your keys</div>
			<div className="name-wallet">{signedUp ? 'Welcome back' : 'Welcome to Bunny'}</div>
			<div className="slogan">Your digital assets, all in one place.</div>
			{signedUp ? (
				<form className="login-form" onSubmit={submit} aria-busy={busy}>
					<div className="password-field">
						<label htmlFor="wallet-password">Master password</label>
						<div className="password-input-wrap">
							<input name="password" id="wallet-password" className="password-input" type={passwordVisible ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" />
							<button className="password-visibility" type="button" aria-label={passwordVisible ? "Hide password" : "Show password"} onClick={() => setPasswordVisible(!passwordVisible)}>{passwordVisible ? "Hide" : "Show"}</button>
						</div>
					</div>
					<div className="password-not-match" role="status" aria-live="polite">{formMessage}</div>
					<button className="unlock-button" type="submit" disabled={!ready || busy || !storageAvailable || damaged}>
						{busy ? "Unlocking…" : "Unlock"}
					</button>
				</form>
			) : (
				<form className="login-form" onSubmit={submit} aria-busy={busy}>
					<div className="password-field">
						<label htmlFor="new-wallet-password">Create a master password</label>
						<div className="password-input-wrap">
							<input name="password" id="new-wallet-password" className="password-new" type={passwordVisible ? "text" : "password"} autoComplete="new-password" minLength={8} placeholder="At least 8 characters" />
							<button className="password-visibility" type="button" aria-label={passwordVisible ? "Hide password" : "Show password"} onClick={() => setPasswordVisible(!passwordVisible)}>{passwordVisible ? "Hide" : "Show"}</button>
						</div>
					</div>
					<div className="password-field">
						<label htmlFor="confirm-wallet-password">Confirm password</label>
						<div className="password-input-wrap">
							<input name="confirmation" id="confirm-wallet-password" className="password-confirm" type={passwordVisible ? "text" : "password"} autoComplete="new-password" minLength={8} placeholder="Re-enter your password" />
							<button className="password-visibility" type="button" aria-label={passwordVisible ? "Hide password" : "Show password"} onClick={() => setPasswordVisible(!passwordVisible)}>{passwordVisible ? "Hide" : "Show"}</button>
						</div>
					</div>
					<div className="password-not-match" role="status" aria-live="polite">{formMessage}</div>
					<button className="create-account-button" type="submit" disabled={!ready || busy || !storageAvailable || damaged}>
						{busy ? "Creating…" : "Create Account"}
					</button>
				</form>
            )}
            {signedUp&&<button type="button" className="bunny-reset-button" disabled={busy||!storageAvailable} onClick={reset}>Reset local wallet</button>}
		</div>
	);
}

export default LoginPage;
