import type { SearchPagination } from "../booru";

type Props = { page: number; loading: boolean; pagination: SearchPagination; knownPages: number[]; navigateToPage: (page: number) => void };

export function GalleryPagination({ page, loading, pagination, knownPages, navigateToPage }: Props) {
  const exactTotal = pagination.totalPages;
  const lastVisiblePage = exactTotal ?? Math.max(1, ...knownPages);
  const start = Math.max(1, Math.min(page - 2, lastVisiblePage - 4));
  const end = Math.min(lastVisiblePage, start + 4);
  const pages = Array.from({ length: Math.max(0, end - start + 1) }, (_, index) => start + index)
    .filter(value => exactTotal !== undefined || knownPages.includes(value));
  const previousFive = Math.max(1, page - 5);
  const nextFive = page + 5;
  const canNext = exactTotal !== undefined ? page < exactTotal : pagination.hasMore;
  const canNextFive = exactTotal !== undefined ? nextFive <= exactTotal : knownPages.includes(nextFive);

  if (pages.length === 0) return null;
  return <footer className="pagination" aria-label="Search results pages">
    <button aria-label="Back five pages" title="Back five pages" disabled={loading || page <= 1} onClick={() => navigateToPage(previousFive)}>&lt;&lt;</button>
    <button aria-label="Previous page" title="Previous page" disabled={loading || page <= 1} onClick={() => navigateToPage(page - 1)}>&lt;</button>
    {pages.map(number => <button key={number} className={number === page ? "page-number active" : "page-number"} aria-current={number === page ? "page" : undefined} disabled={loading || number === page} onClick={() => navigateToPage(number)}>{number}</button>)}
    <button aria-label="Next page" title="Next page" disabled={loading || !canNext} onClick={() => navigateToPage(page + 1)}>&gt;</button>
    <button aria-label="Forward five pages" title="Forward five pages" disabled={loading || !canNextFive} onClick={() => navigateToPage(nextFive)}>&gt;&gt;</button>
    {exactTotal !== undefined && <small className="pagination-total">of {exactTotal}</small>}
  </footer>;
}
