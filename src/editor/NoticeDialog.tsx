import { useUiStore } from '../state/uiStore';
import { Modal } from './Modal';

export function NoticeDialog() {
  const notice = useUiStore((s) => s.notice);
  if (!notice) return null;
  const close = () => useUiStore.getState().setNotice(null);
  const lines = notice.lines ?? [];
  return (
    <Modal title={notice.title} onClose={close} width="480px">
      <div className="notice">
        <p>{notice.message}</p>
        {lines.length > 0 && <ul className="notice-lines">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>}
        <div className="notice-foot"><button type="button" className="btn btn-primary" data-autofocus onClick={close}>OK</button></div>
      </div>
    </Modal>
  );
}
