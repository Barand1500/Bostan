import { I } from './icons';

export default function CatCreateRow({ typed, creating, create }) {
  return (
    <button type="button" className="pr-catpick-item is-create" onClick={create} disabled={creating}>
      <span className="pr-opt-plus">{creating ? <i className="pr-spin" /> : <I.plus size={14} stroke={2.6} />}</span>
      <span className="pr-catpick-name">“{typed}” kategorisi ekle</span>
      <kbd>Enter ↵</kbd>
    </button>
  );
}
