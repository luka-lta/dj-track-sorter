import type { RefObject } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FILTER_LABELS, type TrackFilter } from "@/lib/tracks";

export function TrackToolbar({
  searchRef,
  search,
  filter,
  knownGenres,
  bulkCount,
  suggestionCount,
  onSearchChange,
  onFilterChange,
  onBulkGenre,
  onAcceptSuggestions,
}: {
  searchRef: RefObject<HTMLInputElement | null>;
  search: string;
  filter: TrackFilter;
  knownGenres: string[];
  bulkCount: number;
  suggestionCount: number;
  onSearchChange: (search: string) => void;
  onFilterChange: (filter: TrackFilter) => void;
  onBulkGenre: (genre: string) => void;
  onAcceptSuggestions: () => void;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <div className="relative min-w-48 grow">
        <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={searchRef}
          type="search"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          onKeyDown={(event) => event.key === "Escape" && event.currentTarget.blur()}
          placeholder="Titel, Artist oder Datei suchen"
          aria-label="Tracks durchsuchen"
          className="h-8 w-full rounded-md border border-input bg-transparent pl-8 pr-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
      </div>
      <Select value={filter} onValueChange={(value) => onFilterChange(value as TrackFilter)}>
        <SelectTrigger size="sm" aria-label="Tracks filtern">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(FILTER_LABELS).map(([value, label]) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value="" onValueChange={onBulkGenre} disabled={bulkCount === 0}>
        <SelectTrigger size="sm" aria-label="Genre für alle markierten Tracks setzen">
          <SelectValue placeholder={`Genre für ${bulkCount} markierte`} />
        </SelectTrigger>
        <SelectContent>
          {knownGenres.map((genre) => (
            <SelectItem key={genre} value={genre}>
              {genre}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {suggestionCount > 0 && (
        <Button variant="outline" size="sm" onClick={onAcceptSuggestions}>
          Vorschläge übernehmen ({suggestionCount})
        </Button>
      )}
    </div>
  );
}
