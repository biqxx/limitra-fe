import { blogPageHref, pageCopyText, parsePageCopy } from '@/lib/staticPages';
import Link from 'next/link';
import { Breadcrumbs, EmptyState } from '@/components/ui/Shared';

export function BlogIndexClient({ posts, page, lastPage, copyEntry }) {
  const values = parsePageCopy('blog', copyEntry);
  const copy = (key) => pageCopyText('blog', values, key);
  return (
    <div className="page page-fade">
      <div className="wrap">
        <Breadcrumbs items={[{ label: 'Home', to: ['home'] }, { label: 'Blog' }]} />
        <div style={{ margin: '18px 0 28px' }}>
          <h1>{copy("limitra-journal")}</h1>
          <p className="muted">{copy("stories-buying-guides-and-creator-spotlights")}</p>
        </div>
        {posts.length === 0 ? (
          <EmptyState icon="edit" title={copy("title.no-blog-posts-yet")} body={copy("body.check-back-soon-for-new-guides-and")} />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 20 }}>
            {posts.map((p) => (
              <Link key={p.id || p.slug} href={`/blog/${p.slug || p.id}`} className="card" style={{ padding: 20, display: 'block', textDecoration: 'none', color: 'inherit' }}>
                <b style={{ fontSize: 17, display: 'block', marginBottom: 8 }}>{p.title}</b>
                {p.excerpt && <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.5 }}>{p.excerpt}</p>}
                <span className="link-btn" style={{ marginTop: 12, display: 'inline-block' }}>{copy("read-article")}</span>
              </Link>
            ))}
          </div>
        )}
        {lastPage > 1 && (
          <nav aria-label="Blog pages" className="row" style={{ gap: 12, marginTop: 24 }}>
            {page > 1 && <Link href={blogPageHref(page - 1)} className="btn btn-outline btn-sm">{copy("previous")}</Link>}
            <span>{copy("page") + " "}{page}{" " + copy("of") + " "}{lastPage}</span>
            {page < lastPage && <Link href={blogPageHref(page + 1)} className="btn btn-outline btn-sm">{copy("next")}</Link>}
          </nav>
        )}
      </div>
    </div>
  );
}

