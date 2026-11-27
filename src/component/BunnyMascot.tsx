type Props = { mood?: 'idle' | 'scanning' | 'success' | 'busy'; className?: string };
/** Local vector artwork, animated with transforms only. */
export default function BunnyMascot({mood='idle',className=''}:Props) {
    return <div className={`bunny-mascot bunny-${mood} ${className}`} aria-hidden="true">
        <svg viewBox="0 0 240 240" fill="none">
            <ellipse className="bunny-shadow" cx="120" cy="213" rx="57" ry="10" fill="currentColor" opacity=".14"/>
            <g className="bunny-character">
                <ellipse cx="120" cy="171" rx="48" ry="41" fill="#EAE4FF"/>
                <ellipse cx="91" cy="202" rx="23" ry="11" fill="#F9F6FF"/>
                <ellipse cx="151" cy="202" rx="23" ry="11" fill="#F9F6FF"/>
                <g className="bunny-ear left"><path d="M83 100C66 74 57 21 77 19C96 17 105 69 105 100" fill="#F9F6FF"/><path d="M85 83C76 62 71 34 78 32C86 30 94 64 96 85" fill="#C5B2F4"/></g>
                <g className="bunny-ear right"><path d="M132 99C130 65 146 16 164 22C182 29 160 79 153 105" fill="#F9F6FF"/><path d="M141 85C144 63 155 34 161 36C168 39 155 70 149 89" fill="#C5B2F4"/></g>
                <path d="M61 132C61 99 84 80 119 80C156 80 180 102 180 134C180 164 155 181 120 181C85 181 61 164 61 132Z" fill="#F9F6FF"/>
                <ellipse cx="84" cy="143" rx="13" ry="7" fill="#EDB7DB" opacity=".7"/><ellipse cx="157" cy="143" rx="13" ry="7" fill="#EDB7DB" opacity=".7"/>
                <g className="bunny-eyes"><ellipse cx="98" cy="126" rx="5" ry="7" fill="#35274C"/><ellipse cx="143" cy="126" rx="5" ry="7" fill="#35274C"/><circle cx="99" cy="124" r="1.5" fill="white"/><circle cx="144" cy="124" r="1.5" fill="white"/></g>
                <path d="M115 140Q120 136 125 140L120 145L115 140Z" fill="#8E6CAE"/><path d="M120 145C120 152 110 152 109 148M120 145C120 152 130 152 131 148" stroke="#69527D" strokeWidth="2.5" strokeLinecap="round"/>
                <path d="M99 173C103 166 112 168 120 175C128 168 137 166 141 173C149 186 120 198 120 198C120 198 91 186 99 173Z" fill="#A88AE8"/>
                <ellipse cx="81" cy="174" rx="12" ry="17" transform="rotate(-30 81 174)" fill="#F9F6FF"/><ellipse cx="160" cy="174" rx="12" ry="17" transform="rotate(30 160 174)" fill="#F9F6FF"/>
            </g>
            <g className="bunny-sparkles" stroke="#CFB7FF" strokeWidth="3" strokeLinecap="round"><path d="M36 99V111M30 105H42M197 69V85M189 77H205M198 176V186M193 181H203"/></g>
            <ellipse className="bunny-scan-ring" cx="120" cy="167" rx="91" ry="24" stroke="#B79AFA" strokeWidth="2" strokeDasharray="5 7"/>
        </svg>
    </div>;
}
