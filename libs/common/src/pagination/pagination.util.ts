export interface PaginationParams {
  page: number;
  limit: number;
}

export function paginationArgs({ page, limit }: PaginationParams) {
  return { skip: (page - 1) * limit, take: limit };
}

export function paginationMeta(
  total: number,
  { page, limit }: PaginationParams,
) {
  return {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}
