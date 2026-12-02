import React from 'react';
import { PageSkeleton, type SkeletonVariant } from '../system/Skeleton';

interface ViewFallbackProps {
  label?: string;
  /** Which screen is loading, so the placeholder has that screen's shape. */
  variant?: SkeletonVariant;
}

/** Placeholder shown while a lazily loaded view or modal chunk is fetched. */
export const ViewFallback: React.FC<ViewFallbackProps> = ({ label = 'Loading', variant = 'match' }) => (
  <PageSkeleton variant={variant} label={label} />
);
