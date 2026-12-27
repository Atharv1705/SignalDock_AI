'use client';

import { useEffect, useState, useRef } from 'react';
import { AlertCircle, Download, ChevronLeft, ChevronRight, List, Search } from 'lucide-react';
import { Card } from '@/ui/card';
import { SkeletonTable } from '@/ui/skeleton';
import { FilterBar } from '@/components/filter-bar';
import { IncidentTable } from '@/components/incident-table';
import { IncidentDetailModal } from '@/components/incident-detail-modal';
import { api, Incident } from '@/lib/api';
import { Button } from '@/ui/button';
import { useToast } from '@/components/ui/toast';

export default function IncidentsPage() {
  const [incidents,        setIncidents]        = useState<Incident[]>([]);
  const [loading,          setLoading]          = useState(true);
  const [search,           setSearch]           = useState('');
  const [filters,          setFilters]          = useState<{ service?: string; severity?: string }>({});
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);
  const [services,         setServices]         = useState<string[]>([]);
  const [page,             setPage]             = useState(1);
  const [totalPages,       setTotalPages]       = useState(1);
  const [total,            setTotal]            = useState(0);
  const { pushToast } = useToast();

  const searchRef  = useRef(search);
  const filtersRef = useRef(filters);
  searchRef.current  = search;
  filtersRef.current = filters;

  async function loadIncidents(s: string, f: typeof filters, p: number) {
    setLoading(true);
    try {
      const res = await api.getIncidents({ search: s || undefined, service: f.service, severity: f.severity, page: p, limit: 20 });
      setIncidents(res.incidents);
      setTotal(res.total);
      setTotalPages(res.totalPages);
      setServices([...new Set(res.incidents.map(i => i.service))]);
    } catch {
      pushToast({ title: 'Load failed', description: 'Unable to load incidents.', variant: 'error' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadIncidents('', {}, 1); }, []); // eslint-disable-line

  const handleSearch = (s: string) => { setSearch(s); setPage(1); loadIncidents(s, filtersRef.current, 1); };
  const handleFilter = (f: { service?: string; severity?: string }) => { setFilters(f); setPage(1); loadIncidents(searchRef.current, f, 1); };
  const handlePage   = (p: number) => { setPage(p); loadIncidents(searchRef.current, filtersRef.current, p); };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(incidents, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `incidents-p${page}-${Date.now()}.json`; a.click();
    URL.revokeObjectURL(url);
    pushToast({ title: 'Exported', description: `${incidents.length} incidents downloaded.` });
  };

  return (
    <div className="animate-fade-up space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/20 bg-violet-500/10 px-3 py-1 text-xs font-medium text-violet-400">
              <List className="h-3 w-3" /> Incident Explorer
            </span>
          </div>
          <h1 className="text-3xl font-bold tracking-tight">Incidents</h1>
          <p className="mt-1 text-muted-foreground">
            Browse, search, and filter past incidents
            {total > 0 && (
              <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                <Search className="h-2.5 w-2.5" /> {total.toLocaleString()} total
              </span>
            )}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={handleExport} className="gap-2 shrink-0">
          <Download className="h-4 w-4" /> Export
        </Button>
      </div>

      {/* Filters */}
      <div className="animate-fade-up delay-100">
        <FilterBar onSearch={handleSearch} onFilterChange={handleFilter} services={services} severities={['high', 'medium', 'low']} />
      </div>

      {/* Table */}
      <div className="animate-fade-up delay-200">
        {loading ? (
          <SkeletonTable rows={10} />
        ) : incidents.length === 0 ? (
          <Card className="p-12 text-center border-dashed">
            <AlertCircle className="mx-auto mb-4 h-12 w-12 text-muted-foreground/50" />
            <h3 className="font-semibold">No incidents found</h3>
            <p className="mt-1 text-sm text-muted-foreground">Try adjusting your search or filters</p>
          </Card>
        ) : (
          <IncidentTable incidents={incidents} onIncidentClick={setSelectedIncident} />
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button variant="outline" size="sm" onClick={() => handlePage(Math.max(1, page - 1))} disabled={page === 1 || loading} className="gap-1">
            <ChevronLeft className="h-4 w-4" /> Prev
          </Button>
          <div className="flex items-center gap-1">
            {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
              const p = i + 1;
              return (
                <button key={p} onClick={() => handlePage(p)}
                  className={`h-8 w-8 rounded-lg text-sm font-medium transition-all ${p === page ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-white/5 hover:text-foreground'}`}>
                  {p}
                </button>
              );
            })}
            {totalPages > 7 && <span className="text-muted-foreground px-1">â€¦</span>}
          </div>
          <Button variant="outline" size="sm" onClick={() => handlePage(Math.min(totalPages, page + 1))} disabled={page === totalPages || loading} className="gap-1">
            Next <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}

      <IncidentDetailModal incident={selectedIncident} open={!!selectedIncident} onOpenChange={open => !open && setSelectedIncident(null)} />
    </div>
  );
}

