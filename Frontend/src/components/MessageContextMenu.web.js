import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Reply, Pencil, Pin, Copy, Trash2 } from '../web/icons';
import CornerUpRight from 'lucide-react/icons/corner-up-right';
import './MessageContextMenu.css';

const REACTIONS = ['❤️', '😂', '👍', '🔥'];
const ICONS = { 'arrow-undo-outline': Reply, 'pencil-outline': Pencil, 'pin-outline': Pin,
    'arrow-redo-outline': CornerUpRight, 'copy-outline': Copy, 'trash-outline': Trash2 };
function ActionIcon({ name }) {
    const Icon = ICONS[name];
    return <Icon size={19} strokeWidth={1.8} aria-hidden="true" />;
}

export default function MessageContextMenu({ menu, onClose, onReact }) {
    const panel = useRef(null);
    const [position, setPosition] = useState({ left: 8, top: 8 });
    const apple = /Mac|iPhone|iPad/.test(navigator.platform || '');
    const invoke = action => { if (!action.disabled) { onClose(); action.onPress?.(); } };

    useLayoutEffect(() => {
        if (!menu) return undefined;
        const place = () => {
            const rect = panel.current?.getBoundingClientRect();
            if (!rect) return;
            setPosition({
                left: Math.max(8, Math.min(menu.point?.x ?? innerWidth / 2, innerWidth - rect.width - 8)),
                top: Math.max(8, Math.min(menu.point?.y ?? innerHeight / 3, innerHeight - rect.height - 8)),
            });
        };
        place();
        panel.current?.querySelector('[role="menuitem"]')?.focus({ preventScroll: true });
        window.addEventListener('resize', place);
        return () => window.removeEventListener('resize', place);
    }, [menu]);

    useEffect(() => {
        if (!menu) return undefined;
        const keydown = event => {
            if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); return; }
            const buttons = [...(panel.current?.querySelectorAll('[role="menuitem"]:not(:disabled)') || [])];
            if (['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End', 'Tab'].includes(event.key)) {
                event.preventDefault(); event.stopPropagation();
                const index = buttons.indexOf(document.activeElement);
                const backwards = ['ArrowUp', 'ArrowLeft'].includes(event.key) || (event.key === 'Tab' && event.shiftKey);
                const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
                    : (index + (backwards ? -1 : 1) + buttons.length) % buttons.length;
                buttons[next]?.focus(); return;
            }
            const modified = event.ctrlKey || event.metaKey;
            const action = menu.actions.find(item => !item.disabled && (
                (item.id === 'copy' && modified && event.key.toLowerCase() === 'c')
                || (!modified && !event.altKey && ((item.id === 'reply' && event.key.toLowerCase() === 'r')
                    || (item.id === 'edit' && event.key.toLowerCase() === 'e') || (item.id === 'delete' && event.key === 'Delete')))
            ));
            if (action) { event.preventDefault(); event.stopPropagation(); invoke(action); }
        };
        window.addEventListener('keydown', keydown, true);
        return () => window.removeEventListener('keydown', keydown, true);
    }, [menu, onClose]);

    if (!menu) return null;
    return createPortal(<div className="nagomi-message-menu-layer" onPointerDown={event => {
        if (event.target === event.currentTarget) onClose();
    }} onContextMenu={event => { event.preventDefault(); if (event.target === event.currentTarget) onClose(); }}>
        <div ref={panel} role="menu" aria-label="Menu tin nhắn" className="nagomi-message-menu" style={position}>
            <div className="nagomi-message-menu-reactions">
                {REACTIONS.map(emoji => <button key={emoji} type="button" role="menuitem" aria-label={`Thả cảm xúc ${emoji}`} title={emoji}
                    onClick={() => { onClose(); onReact(menu.message, emoji); }}>{emoji}</button>)}
            </div>
            <div className="nagomi-message-menu-actions">
                {menu.actions.map(action => <button key={action.id} type="button" role="menuitem" disabled={action.disabled}
                    aria-label={action.text} className={action.id === 'delete' ? 'is-destructive' : ''} onClick={() => invoke(action)}>
                    <ActionIcon name={action.icon} />
                    <span className="nagomi-message-menu-label">{action.text}</span>
                    {action.shortcut && <kbd>{action.id === 'copy' ? (apple ? '⌘C' : 'Ctrl+C') : action.shortcut}</kbd>}
                </button>)}
            </div>
        </div>
    </div>, document.body);
}
