import { localTestKey } from './surfpoolTestSession';
import LocalSurfpoolTest from './LocalSurfpoolTest';
// import { StrictMode } from 'react'
import { Provider } from 'react-redux'
import { store } from './redux/store'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import './design-refresh.css'
import './bunny-theme.css'

if (location.protocol === 'chrome-extension:') document.documentElement.classList.add('bunny-extension-document');

createRoot(document.getElementById('root')!).render(
    <Provider store={store}>
        {localTestKey ? <LocalSurfpoolTest /> : <App />}
    </Provider>,
)
