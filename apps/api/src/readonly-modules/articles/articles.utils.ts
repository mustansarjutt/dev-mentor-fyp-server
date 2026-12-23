export interface ArticleWithTags {
  tags: { tag: { id: string; name: string; slug: string } }[];
}

export function formatArticle<T extends ArticleWithTags>(article: T) {
  return { ...article, tags: article.tags.map(({ tag }) => tag) };
}
