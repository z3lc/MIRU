import { useState, type FormEvent } from "react";
import type { SearchPagination } from "../booru";

type Props = { page: number; loading: boolean; pagination: SearchPagination; knownPages: number[]; navigateToPage: (page: number) => void };

export function GalleryPagination({ page, loading, pagination, knownPages, navigateToPage }: Props) {
  const [pageInput, setPageInput] = useState("");
  const exactTotal = pagination.totalPages;
  const lastVisiblePage = exactTotal ?? Math.max(page, ...knownPages, 1);
  const start = exactTotal !== undefined
    ? Math.max(1, Math.min(page - 2, lastVisiblePage - 4))
    : Math.max(1, page - 2);
  const end = exactTotal !== undefined
    ? Math.min(lastVisiblePage, start + 4)
    : page + (pagination.hasMore ? 2 : 0);
  const pages = Array.from({ length: Math.max(0, end - start + 1) }, (_, index) => start + index);
  const previousFive = Math.max(1, page - 5);
  const nextFive = page + 5;
  const canNext = exactTotal !== undefined ? page < exactTotal : pagination.hasMore;
  const canNextFive = exactTotal !== undefined ? nextFive <= exactTotal : pagination.hasMore;

  function submitPage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const requested = Number.parseInt(pageInput, 10);
    if (!Number.isFinite(requested) || requested < 1) return;
    navigateToPage(exactTotal !== undefined ? Math.min(requested, exactTotal) : requested);
    setPageInput("");
  }

  if (pages.length === 0) return null;
  return <footer className="pagination" aria-label="Search results pages">
    <button aria-label="First page" title="First page" disabled={loading || page <= 1} onClick={() => navigateToPage(1)}><span className="miru-symbol" aria-hidden="true">first_page</span></button>
    <button aria-label="Back five pages" title="Back five pages" disabled={loading || page <= 1} onClick={() => navigateToPage(previousFive)}><span className="miru-symbol" aria-hidden="true">keyboard_double_arrow_left</span></button>
    <button aria-label="Previous page" title="Previous page" disabled={loading || page <= 1} onClick={() => navigateToPage(page - 1)}><span className="miru-symbol" aria-hidden="true">chevron_left</span></button>
    {pages.map(number => <button key={number} className={number === page ? "page-number active" : "page-number"} aria-current={number === page ? "page" : undefined} disabled={loading || number === page} onClick={() => navigateToPage(number)}>{number}</button>)}
    <button aria-label="Next page" title="Next page" disabled={loading || !canNext} onClick={() => navigateToPage(page + 1)}><span className="miru-symbol" aria-hidden="true">chevron_right</span></button>
    <button aria-label="Forward five pages" title="Forward five pages" disabled={loading || !canNextFive} onClick={() => navigateToPage(nextFive)}><span className="miru-symbol" aria-hidden="true">keyboard_double_arrow_right</span></button>
    <button aria-label="Last page" title="Last page" disabled={loading || exactTotal === undefined || page >= exactTotal} onClick={() => exactTotal !== undefined && navigateToPage(exactTotal)}><span className="miru-symbol" aria-hidden="true">last_page</span></button>
    <form className="pagination-jump" onSubmit={submitPage}>
      <input aria-label="Jump to page" inputMode="numeric" pattern="[0-9]*" min="1" type="number" placeholder="#" value={pageInput} disabled={loading} onChange={event => setPageInput(event.target.value)} />
      <button type="submit" disabled={loading || !pageInput.trim()}>Go</button>
    </form>
    {exactTotal !== undefined && <small className="pagination-total">of {exactTotal}</small>}
  </footer>;
}
