import { queryOptions } from '@tanstack/react-query';
import { PortfolioSummarySchema } from '@cartera/contracts';
import { request } from '@/shared/api/http';

export const portfolioKeys = {
  all: ['portfolio'] as const,
  summary: () => [...portfolioKeys.all, 'summary'] as const,
};

export const portfolioApi = {
  getSummary: () => request('/portfolio/summary', PortfolioSummarySchema),
};

export const summaryQueryOptions = () =>
  queryOptions({ queryKey: portfolioKeys.summary(), queryFn: portfolioApi.getSummary });
