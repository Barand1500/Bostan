import { I } from './icons';
import { PAGE_SIZES } from './helpers';

export default function Pagination({ page, totalPages, pageSize, total, onPage, onPageSize }) {
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  const nums = [];
  for (let i = Math.max(1, page - 2); i <= Math.min(totalPages, page + 2); i++) nums.push(i);

  return (
    <nav className="pr-pager" aria-label="Sayfalama">
      <div className="pr-pager-info">
        <span>{total > 0 ? <><b>{start}–{end}</b> / {total} ürün</> : '0 ürün'}</span>
        <div className="pr-seg is-sm" role="group" aria-label="Sayfa başına">
          {PAGE_SIZES.map((n) => (
            <button key={n} type="button" className={pageSize === n ? 'is-on' : ''} onClick={() => onPageSize(n)}>{n}</button>
          ))}
        </div>
      </div>
      {totalPages > 1 && (
        <div className="pr-pager-nav">
          <button type="button" className="pr-pg" disabled={page === 1} onClick={() => onPage(page - 1)} aria-label="Önceki sayfa"><I.chevLeft size={16} /></button>
          {nums[0] > 1 && <><button type="button" className="pr-pg" onClick={() => onPage(1)}>1</button>{nums[0] > 2 && <span className="pr-pg-gap">…</span>}</>}
          {nums.map((n) => (
            <button key={n} type="button" className={`pr-pg${n === page ? ' is-on' : ''}`} onClick={() => onPage(n)} aria-current={n === page ? 'page' : undefined}>{n}</button>
          ))}
          {nums[nums.length - 1] < totalPages && <>{nums[nums.length - 1] < totalPages - 1 && <span className="pr-pg-gap">…</span>}<button type="button" className="pr-pg" onClick={() => onPage(totalPages)}>{totalPages}</button></>}
          <button type="button" className="pr-pg" disabled={page === totalPages} onClick={() => onPage(page + 1)} aria-label="Sonraki sayfa"><I.chevRight size={16} /></button>
        </div>
      )}
    </nav>
  );
}
