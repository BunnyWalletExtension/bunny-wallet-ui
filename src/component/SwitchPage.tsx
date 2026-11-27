import './styles/SwitchPage.css';
import { useDispatch, useSelector } from 'react-redux';
import { changePage } from '../redux/slices/pageSlice';
import UiIcon from './UiIcon';
import type { UiIconName } from './UiIcon';

const listPages: string[] = ['token-page', 'earn-page', 'swap-page', 'activity-page'];
const pageLabels: Record<string, string> = {
    'token-page': 'Assets',
    'earn-page': 'Earn',
    'swap-page': 'Swap',
    'activity-page': 'Activity',
};
const pageIcons: Record<string, UiIconName> = { 'token-page': 'wallet', 'earn-page': 'earn', 'swap-page': 'swap', 'activity-page': 'activity' };

function SwitchPage() {
    const pageCurrent = useSelector((state: any) => state.page.value);
    const dispatch = useDispatch();const locked=useSelector((s:any)=>Object.keys(s.chain.locks).length>0);

    return (
        listPages.includes(pageCurrent) &&
        <div className='switch-page'>
            {listPages.map((page) => (
                <button
                    type="button"
                    disabled={locked}
                    key={page}
                    className={`switch-page-item`}
                    aria-label={pageLabels[page]}
                    aria-current={pageCurrent === page ? 'page' : undefined}
                    onClick={() => dispatch(changePage(page))}
                >
                    <UiIcon name={pageIcons[page]} />
                    <span>{pageLabels[page]}</span>
                </button>
            ))}
        </div>
    );
}

export default SwitchPage;
