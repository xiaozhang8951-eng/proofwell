import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { ArticleCard } from '@/components/cards';
import { BreadcrumbSchema } from '@/components/seo';
import { getArticles, isArticleListed } from '@/lib/content';
import { pageRobots } from '@/lib/indexing';
import { pageMetadata } from '@/lib/metadata';
import { categories } from '@/lib/pages';
import { isPublishedArticle } from '@/lib/public-routes';
import { pillars, siteUrl } from '@/lib/site';

const category = categories['buying-guides'];
export const metadata: Metadata = {
  ...pageMetadata({ title: 'Buying Guides', description: category.description, path: '/buying-guides', origin: siteUrl }),
  robots: pageRobots(true),
};

export default function BuyingGuidesPage() {
  const articles = getArticles().filter(article => article.section === 'buying-guides' && isArticleListed(article) && isPublishedArticle(article));
  const count = articles.length + 1;
  return <div className="landing-page">
    <header className="page-intro"><span className="eyebrow">BUYING GUIDES</span><h1>{category.title}</h1><p>{category.description}</p></header>
    <nav className="topic-pills" aria-label="Explore categories">{[['All Topics', '/topics'], ...pillars.map(pillar => [pillar.name, pillar.href])].map(([name, href]) => <Link href={href} key={href}>{name}</Link>)}</nav>
    <section aria-labelledby="published-guides">
      <h2 id="published-guides" className="sr-only">Published buying guides</h2>
      <div className="collection-label"><span className="eyebrow">THE EDITORIAL LIBRARY</span><span>{count} {count === 1 ? 'guide' : 'guides'} · Editorial collection</span></div>
      <div className="three-grid">
        <Link className="article-card" href="/red-light-therapy#device-catalog" aria-label="Red Light Therapy Device Buying Guide">
          <div className="card-art"><Image src="/images/products/red-light-therapy-device-types-dome-v2.webp" alt="Original illustration of a face mask, face-and-neck system and body-area LED dome." fill sizes="(max-width: 700px) 90vw, 30vw" className="card-diagram-image"/><span className="art-arrow"><ArrowUpRight size={17}/></span></div>
          <div className="card-meta"><span>BUYING GUIDES</span><span className="draft-dot">DEVICE DISCOVERY GUIDE</span></div>
          <h3>Red Light Therapy Device Buying Guide</h3>
          <p>Compare LED face masks, face-and-neck systems and body-area devices by budget, features and supplier-listed specifications.</p>
          <span className="text-link">Explore devices <ArrowRight size={14}/></span>
        </Link>
        {articles.map((article, index) => <ArticleCard article={article} index={index} key={article.slug}/>)}
      </div>
    </section>
    <BreadcrumbSchema items={[{ name: 'Home', path: '/' }, { name: 'Buying Guides', path: '/buying-guides' }]}/>
  </div>;
}
