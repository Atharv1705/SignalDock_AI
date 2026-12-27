'use client';

import { Search, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Card } from '@/ui/card';
import { cn } from '@/lib/utils';

interface FilterBarProps {
  onSearch: (search: string) => void;
  onFilterChange: (filters: { service?: string; severity?: string }) => void;
  services?: string[];
  severities?: string[];
}

export function FilterBar({
  onSearch,
  onFilterChange,
  services = [],
  severities = [],
}: FilterBarProps) {
  const [searchValue,   setSearchValue]   = useState('');
  const [serviceValue,  setServiceValue]  = useState('');
  const [severityValue, setSeverityValue] = useState('');

  // Stable refs so effects don't re-run when parent re-renders
  const onSearchRef       = useRef(onSearch);
  const onFilterChangeRef = useRef(onFilterChange);
  useEffect(() => { onSearchRef.current       = onSearch;       }, [onSearch]);
  useEffect(() => { onFilterChangeRef.current = onFilterChange; }, [onFilterChange]);

  // Debounced search
  useEffect(() => {
    const t = setTimeout(() => onSearchRef.current(searchValue), 300);
    return () => clearTimeout(t);
  }, [searchValue]);

  // Immediate filter change
  useEffect(() => {
    onFilterChangeRef.current({
      service:  serviceValue  || undefined,
      severity: severityValue || undefined,
    });
  }, [serviceValue, severityValue]);

  const clearAll = useCallback(() => {
    setSearchValue('');
    setServiceValue('');
    setSeverityValue('');
  }, []);

  const hasFilters = searchValue || serviceValue || severityValue;

  return (
    <Card className="p-4">
      <div className="flex flex-wrap gap-3">
        {/* Search */}
        <div className="relative min-w-[160px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search incidents…"
            value={searchValue}
            onChange={(e) => setSearchValue(e.target.value)}
            className={cn(
              'w-full rounded-lg border border-input bg-background py-2 pl-10 pr-4 text-sm',
              'focus:outline-none focus:ring-2 focus:ring-ring'
            )}
          />
        </div>

        {/* Service filter */}
        <select
          value={serviceValue}
          onChange={(e) => setServiceValue(e.target.value)}
          className={cn(
            'cursor-pointer min-w-[140px] rounded-lg border border-input bg-background px-4 py-2 text-sm',
            'focus:outline-none focus:ring-2 focus:ring-ring'
          )}
        >
          <option value="">All Services</option>
          {services.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>

        {/* Severity filter */}
        <select
          value={severityValue}
          onChange={(e) => setSeverityValue(e.target.value)}
          className={cn(
            'cursor-pointer min-w-[140px] rounded-lg border border-input bg-background px-4 py-2 text-sm',
            'focus:outline-none focus:ring-2 focus:ring-ring'
          )}
        >
          <option value="">All Severities</option>
          {severities.map((s) => (
            <option key={s} value={s} className="capitalize">{s}</option>
          ))}
        </select>

        {/* Clear button */}
        {hasFilters && (
          <button
            onClick={clearAll}
            className="flex items-center gap-1.5 rounded-lg border border-input bg-background px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
            Clear
          </button>
        )}
      </div>
    </Card>
  );
}
