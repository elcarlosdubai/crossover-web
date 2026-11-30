"use client";
import React from "react";

interface PaginationBarProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (nextPage: number) => void;
  label?: string;
}

export default function PaginationBar({
  page,
  pageSize,
  total,
  onPageChange,
  label = "registros",
}: PaginationBarProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= 0) return null;

  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 bg-white border border-gray-200/80 rounded-2xl text-xs">
      <p className="text-gray-500 font-medium">
        Mostrando <strong className="text-gray-900">{from}-{to}</strong> de{" "}
        <strong className="text-gray-900">{total}</strong> {label}
      </p>

      <div className="flex items-center gap-1.5 self-end sm:self-auto">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className="px-3 py-1.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition"
        >
          Anterior
        </button>

        <span className="px-3 py-1.5 rounded-xl bg-gray-100 text-gray-800 font-bold">
          {page} / {totalPages}
        </span>

        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          className="px-3 py-1.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition"
        >
          Siguiente
        </button>
      </div>
    </div>
  );
}
