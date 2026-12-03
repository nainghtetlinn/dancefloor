"use client";

import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { cn } from "@/lib/utils";
import { getPaginationItems } from "../_lib/track-list";

interface TracksPaginationProps {
  page: number;
  totalPages: number;
  isPlaceholderData: boolean;
  buildPageHref: (targetPage: number) => string;
  onPageChange: (targetPage: number) => void;
}

export function TracksPagination({
  page,
  totalPages,
  isPlaceholderData,
  buildPageHref,
  onPageChange,
}: TracksPaginationProps) {
  if (totalPages <= 1) {
    return null;
  }

  const paginationItems = getPaginationItems(page, totalPages);
  const isPreviousDisabled = isPlaceholderData || page <= 1;
  const isNextDisabled = isPlaceholderData || page >= totalPages;

  const pageLinkProps = (targetPage: number, isDisabled = false) => ({
    href: isDisabled ? undefined : buildPageHref(targetPage),
    "aria-disabled": isDisabled || undefined,
    tabIndex: isDisabled ? -1 : undefined,
    className: cn(isDisabled && "pointer-events-none opacity-50"),
    onClick: (event: React.MouseEvent<HTMLAnchorElement>) => {
      event.preventDefault();
      if (!isDisabled && targetPage !== page) {
        onPageChange(targetPage);
      }
    },
  });

  return (
    <Pagination aria-busy={isPlaceholderData || undefined}>
      <PaginationContent>
        <PaginationItem>
          <PaginationPrevious
            {...pageLinkProps(page - 1, isPreviousDisabled)}
          />
        </PaginationItem>

        {paginationItems.map((item, index) =>
          item === "ellipsis" ? (
            <PaginationItem key={`ellipsis-${index}`}>
              <PaginationEllipsis />
            </PaginationItem>
          ) : (
            <PaginationItem key={item}>
              <PaginationLink
                {...pageLinkProps(item, isPlaceholderData)}
                isActive={item === page}
              >
                {item}
              </PaginationLink>
            </PaginationItem>
          ),
        )}

        <PaginationItem>
          <PaginationNext {...pageLinkProps(page + 1, isNextDisabled)} />
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );
}
