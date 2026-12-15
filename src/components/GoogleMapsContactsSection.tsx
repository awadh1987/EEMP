import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Building2,
  Clock,
  ExternalLink,
  Mail,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Plus,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import type { UiLanguage } from '../i18n/uiStrings';
import type { ProductionProfile } from '../types/marketing';
import type { OfficeLocationRecord, PortalScope } from '../types/dealsMaps';
import { useActionGuard } from '../hooks/useActionGuard';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

function isQuotaError(err: unknown): boolean {
  const txt = String(err ?? '');
  return (
    txt.includes('RESOURCE_EXHAUSTED') ||
    txt.includes('OVER_QUERY_LIMIT') ||
    txt.includes('QuotaExceeded') ||
    txt.includes('429')
  );
}

// Smooth camera panner synced to selected office location
const MapCameraController: React.FC<{ lat: number; lng: number; zoom?: number }> = ({
  lat,
  lng,
  zoom = 12,
}) => {
  const map = useMap();
  useEffect(() => {
    if (!map || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    map.panTo({ lat, lng });
    map.setZoom(zoom);
  }, [map, lat, lng, zoom]);
  return null;
};

// Individual AdvancedMarker with anchored InfoWindow
const OfficeMapMarker: React.FC<{
  location: OfficeLocationRecord;
  selected: boolean;
  isAr: boolean;
  onSelect: (loc: OfficeLocationRecord) => void;
}> = ({ location, selected, isAr, onSelect }) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const pinColor =
    location.portalScope === 'eemp'
      ? '#0f766e'
      : location.portalScope === 'tenant'
      ? '#1d4ed8'
      : '#b45309';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: location.lat, lng: location.lng }}
        title={isAr ? location.branchNameAr || location.branchNameEn : location.branchNameEn}
        onClick={() => onSelect(location)}
      >
        <Pin
          background={pinColor}
          borderColor="#ffffff"
          glyphColor="#ffffff"
          scale={selected ? 1.25 : 1}
        />
      </AdvancedMarker>
      {selected && marker && (
        <InfoWindow anchor={marker} maxWidth={270} onCloseClick={() => onSelect(location)}>
          <div className="p-1 text-slate-900 space-y-1.5 text-xs">
            <p className="font-bold text-slate-950">
              {isAr ? location.branchNameAr || location.branchNameEn : location.branchNameEn}
            </p>
            <p className="text-[11px] text-slate-600">{location.addressLine}</p>
            <p className="text-[11px] text-slate-500">
              {location.city}, {location.country} · {location.workingHours}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {location.phone && (
                <a
                  href={`tel:${location.phone.replace(/\s+/g, '')}`}
                  className="text-[11px] font-semibold text-teal-700 hover:underline"
                >
                  {location.phone}
                </a>
              )}
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${location.lat},${location.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
              >
                <span>{isAr ? 'الاتجاهات' : 'Directions'}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

// Modern Places API (New) Autocomplete Search using AutocompleteSuggestion + AutocompleteSessionToken
interface GmpPlacePrediction {
  placeId?: string;
  text: { text: string };
  toPlace: () => {
    displayName?: string | null;
    formattedAddress?: string | null;
    location?: { lat: (() => number) | number; lng: (() => number) | number } | null;
    fetchFields: (opts: { fields: string[] }) => Promise<unknown>;
  };
}

interface GmpAutocompleteSuggestion {
  placePrediction?: GmpPlacePrediction | null;
}

const PlacesAddressPicker: React.FC<{
  isAr: boolean;
  onPlaceResolved: (resolved: {
    displayName: string;
    formattedAddress: string;
    lat: number;
    lng: number;
    placeId: string;
  }) => void;
}> = ({ isAr, onPlaceResolved }) => {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<GmpAutocompleteSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const sessionTokenRef = useRef<unknown>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);

  const trimmed = query.trim();

  useEffect(() => {
    if (!placesLib) return;
    if (trimmed.length < 2) {
      lastFetchedKeyRef.current = null;
      setSuggestions([]);
      setSearchError(null);
      setIsLoading(false);
      return;
    }

    const requestKey = `${trimmed}::${isAr ? 'ar' : 'en'}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;
      const lib = placesLib as unknown as {
        AutocompleteSessionToken: new () => unknown;
        AutocompleteSuggestion: {
          fetchAutocompleteSuggestions: (req: {
            input: string;
            language: string;
            sessionToken: unknown;
          }) => Promise<{ suggestions?: GmpAutocompleteSuggestion[] }>;
        };
      };
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new lib.AutocompleteSessionToken();
      }
      setIsLoading(true);
      setSearchError(null);

      lib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        language: isAr ? 'ar' : 'en',
        sessionToken: sessionTokenRef.current,
      })
        .then((res: { suggestions?: GmpAutocompleteSuggestion[] }) => {
          if (cancelled) return;
          setSuggestions(res.suggestions || []);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setSuggestions([]);
          setIsLoading(false);
          if (isQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setSearchError(
            isAr
              ? 'تعذر جلب اقتراحات العناوين من خرائط جوجل حالياً.'
              : 'Unable to fetch address suggestions right now.'
          );
        });
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, trimmed, isAr]);

  const handleSelectPrediction = useCallback(
    async (suggestion: GmpAutocompleteSuggestion) => {
      const pred = suggestion.placePrediction;
      if (!pred) return;
      const place = pred.toPlace();
      try {
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location', 'viewport'],
        });
        const loc = place.location;
        if (loc) {
          onPlaceResolved({
            displayName: place.displayName || pred.text.text,
            formattedAddress: place.formattedAddress || pred.text.text,
            lat: typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat),
            lng: typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng),
            placeId: pred.placeId || '',
          });
        }
        setQuery('');
        setSuggestions([]);
        sessionTokenRef.current = null;
        lastFetchedKeyRef.current = null;
      } catch (err: unknown) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setSearchError(
          isAr ? 'تعذر جلب إحداثيات المكان المختار.' : 'Could not fetch place coordinates.'
        );
      }
    },
    [onPlaceResolved, isAr]
  );

  return (
    <div className="relative">
      <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-teal-500/40 bg-white dark:bg-slate-900">
        <Search className="w-3.5 h-3.5 text-teal-600 shrink-0" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            isAr
              ? 'ابحث عن عنوان حقيقي عبر خرائط جوجل (Places API)...'
              : 'Search a verified address via Google Maps Places...'
          }
          className="w-full text-xs bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none"
        />
        {isLoading && (
          <span className="text-[10px] text-teal-600 shrink-0">
            {isAr ? 'بحث...' : 'Searching...'}
          </span>
        )}
      </div>

      {searchError && <p className="text-[11px] text-amber-600 mt-1">{searchError}</p>}

      {suggestions.length > 0 && (
        <ul className="absolute z-30 mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl divide-y divide-slate-100 dark:divide-slate-800 max-h-52 overflow-y-auto">
          {suggestions.map((s) => {
            const pred = s.placePrediction;
            if (!pred) return null;
            return (
              <li key={pred.placeId || pred.text.text}>
                <button
                  type="button"
                  onClick={() => void handleSelectPrediction(s)}
                  className="w-full text-start px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-100 hover:bg-teal-50 dark:hover:bg-teal-950/50 flex items-center gap-2"
                >
                  <MapPin className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                  <span className="truncate">{pred.text.text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

interface GoogleMapsContactsSectionProps {
  locations: OfficeLocationRecord[];
  productions?: ProductionProfile[];
  uiLang: UiLanguage;
  mode?: 'landing' | 'portal';
  defaultTenantSlug?: string;
  onRefresh?: () => Promise<void>;
  onNotify?: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export const GoogleMapsContactsSection: React.FC<GoogleMapsContactsSectionProps> = ({
  locations,
  productions = [],
  uiLang,
  mode = 'landing',
  defaultTenantSlug,
  onRefresh,
  onNotify,
}) => {
  const isAr = uiLang === 'ar';
  const { isBusy, runGuarded } = useActionGuard();

  const [scopeTab, setScopeTab] = useState<'all' | PortalScope>('all');
  const [selectedLocId, setSelectedLocId] = useState<number | null>(locations[0]?.id ?? null);

  const visibleLocations = useMemo(() => {
    let list = locations;
    if (defaultTenantSlug && defaultTenantSlug !== 'all' && mode === 'portal') {
      const scoped = locations.filter(
        (l) => l.tenantSlug === defaultTenantSlug || l.tenantSlug === '_platform'
      );
      if (scoped.length > 0) list = scoped;
    }
    if (scopeTab === 'all') return list;
    return list.filter((l) => l.portalScope === scopeTab);
  }, [locations, scopeTab, defaultTenantSlug, mode]);

  const activeLocation =
    visibleLocations.find((l) => l.id === selectedLocId) || visibleLocations[0] || null;

  // Portal location editor form state
  const [showEditor, setShowEditor] = useState(false);
  const [editId, setEditId] = useState<number | undefined>(undefined);
  const [tenantSlug, setTenantSlug] = useState(defaultTenantSlug || '_platform');
  const [portalScope, setPortalScope] = useState<PortalScope>('eemp');
  const [branchNameEn, setBranchNameEn] = useState('');
  const [branchNameAr, setBranchNameAr] = useState('');
  const [roleLabel, setRoleLabel] = useState('Headquarters');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [workingHours, setWorkingHours] = useState('Sun–Thu · 09:00–18:00');
  const [lat, setLat] = useState(15.3324);
  const [lng, setLng] = useState(44.191);
  const [placeId, setPlaceId] = useState('');
  const [isPrimary, setIsPrimary] = useState(false);

  const openEditorFor = (loc?: OfficeLocationRecord) => {
    if (loc) {
      setEditId(loc.id);
      setTenantSlug(loc.tenantSlug);
      setPortalScope(loc.portalScope);
      setBranchNameEn(loc.branchNameEn);
      setBranchNameAr(loc.branchNameAr);
      setRoleLabel(loc.roleLabel);
      setAddressLine(loc.addressLine);
      setCity(loc.city);
      setCountry(loc.country);
      setPhone(loc.phone);
      setWhatsapp(loc.whatsapp);
      setEmail(loc.email);
      setWorkingHours(loc.workingHours);
      setLat(loc.lat);
      setLng(loc.lng);
      setPlaceId(loc.placeId);
      setIsPrimary(loc.isPrimary);
    } else {
      setEditId(undefined);
      setTenantSlug(defaultTenantSlug || '_platform');
      setPortalScope(defaultTenantSlug && defaultTenantSlug !== '_platform' ? 'tenant' : 'eemp');
      setBranchNameEn('');
      setBranchNameAr('');
      setRoleLabel('Branch Office');
      setAddressLine('');
      setCity('');
      setCountry('');
      setPhone('');
      setWhatsapp('');
      setEmail('');
      setWorkingHours('Sun–Thu · 09:00–18:00');
      setLat(activeLocation?.lat ?? 15.3324);
      setLng(activeLocation?.lng ?? 44.191);
      setPlaceId('');
      setIsPrimary(false);
    }
    setShowEditor(true);
  };

  const handleSaveLocation = async () => {
    if (!branchNameEn.trim() || !addressLine.trim() || !city.trim() || !country.trim()) {
      onNotify?.(
        'error',
        isAr
          ? 'اسم الفرع والعنوان والمدينة والدولة مطلوبة.'
          : 'Branch name, address, city, and country are required.'
      );
      return;
    }
    await runGuarded('save_office_location', async () => {
      try {
        const res = await fetch('/api/deals/locations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: editId,
            tenantSlug,
            portalScope,
            branchNameEn: branchNameEn.trim(),
            branchNameAr: branchNameAr.trim() || branchNameEn.trim(),
            roleLabel: roleLabel.trim(),
            addressLine: addressLine.trim(),
            city: city.trim(),
            country: country.trim(),
            phone: phone.trim(),
            whatsapp: whatsapp.trim(),
            email: email.trim(),
            workingHours: workingHours.trim(),
            lat,
            lng,
            placeId,
            isPrimary,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to save location.');
        await onRefresh?.();
        setSelectedLocId(data.location.id);
        setShowEditor(false);
        onNotify?.(
          'success',
          isAr ? 'تم حفظ الموقع وبيانات التواصل بنجاح.' : 'Office location & contact details saved.'
        );
      } catch (err) {
        onNotify?.('error', err instanceof Error ? err.message : 'Failed to save location.');
      }
    });
  };

  const handleDeleteLocation = async (id: number) => {
    await runGuarded(`del_loc_${id}`, async () => {
      try {
        const res = await fetch(`/api/deals/locations/${id}`, { method: 'DELETE' });
        if (!res.ok) throw new Error('Delete failed.');
        await onRefresh?.();
        onNotify?.('success', isAr ? 'تم حذف الموقع.' : 'Location removed.');
      } catch (err) {
        onNotify?.('error', err instanceof Error ? err.message : 'Failed to remove location.');
      }
    });
  };

  const mapCenter = activeLocation
    ? { lat: activeLocation.lat, lng: activeLocation.lng }
    : { lat: 15.3324, lng: 44.191 };

  const content = (
    <div className="space-y-6">
      {/* Section Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">
            {isAr
              ? 'بيانات التواصل والمواقع الجغرافية التفاعلية عبر خرائط جوجل'
              : 'Direct Contacts & Interactive Google Maps Locations'}
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            {isAr
              ? 'مقرات EEMP ومكاتب المنشآت وبوابات العملاء على الخريطة'
              : 'EEMP Headquarters, Tenant Studios & Client Portal Offices'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', en: 'All Locations', ar: 'جميع المواقع' },
              { id: 'eemp', en: 'EEMP HQ', ar: 'مقرات EEMP' },
              { id: 'tenant', en: 'Tenant Offices', ar: 'مكاتب المنشآت' },
              { id: 'client_portal', en: 'Client Portals', ar: 'بوابات العملاء' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setScopeTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                scopeTab === tab.id
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {isAr ? tab.ar : tab.en}
            </button>
          ))}

          {mode === 'portal' && (
            <button
              type="button"
              onClick={() => openEditorFor()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isAr ? 'إضافة مكتب / موقع' : 'Add Office / Pin'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Add / Edit Office Location Drawer (Portal Mode) */}
      {mode === 'portal' && showEditor && (
        <div className="eemp-light-card eemp-glass-surface rounded-2xl border border-teal-500/40 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
              {editId
                ? isAr
                  ? 'تعديل بيانات التواصل وموقع الخريطة'
                  : 'Edit Office Contact & Map Pin'
                : isAr
                ? 'إضافة فرع أو مكتب جديد عبر خرائط جوجل'
                : 'Add Verified Office Location via Google Maps'}
            </h3>
            <button
              type="button"
              onClick={() => setShowEditor(false)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
          </div>

          {MAPS_API_KEY && (
            <PlacesAddressPicker
              isAr={isAr}
              onPlaceResolved={(resolved) => {
                setAddressLine(resolved.formattedAddress);
                setLat(resolved.lat);
                setLng(resolved.lng);
                setPlaceId(resolved.placeId);
                if (!branchNameEn) setBranchNameEn(resolved.displayName);
                const parts = resolved.formattedAddress.split(',').map((s) => s.trim());
                if (parts.length >= 2) {
                  setCity(parts[parts.length - 2] || city);
                  setCountry(parts[parts.length - 1] || country);
                }
              }}
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <select
              value={portalScope}
              onChange={(e) => setPortalScope(e.target.value as PortalScope)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              <option value="eemp">EEMP Platform Office</option>
              <option value="tenant">Tenant Studio Office</option>
              <option value="client_portal">Client Portal Office</option>
            </select>
            <select
              value={tenantSlug}
              onChange={(e) => setTenantSlug(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            >
              <option value="_platform">EEMP Core (_platform)</option>
              {productions.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {isAr ? p.nameAr : p.nameEn}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={branchNameEn}
              onChange={(e) => setBranchNameEn(e.target.value)}
              placeholder="Branch Name (EN) *"
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <input
              type="text"
              value={branchNameAr}
              onChange={(e) => setBranchNameAr(e.target.value)}
              placeholder="اسم الفرع (بالعربية)"
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <input
              type="text"
              value={addressLine}
              onChange={(e) => setAddressLine(e.target.value)}
              placeholder="Street / Building Address *"
              className="sm:col-span-2 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="City *"
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <input
              type="text"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="Country *"
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone (+967...)"
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <input
              type="tel"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="WhatsApp (+967...)"
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Contact Email"
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <input
              type="text"
              value={workingHours}
              onChange={(e) => setWorkingHours(e.target.value)}
              placeholder="Working Hours"
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3 text-xs font-mono-tabular text-slate-500">
              <span>Lat: {lat.toFixed(5)}</span>
              <span>Lng: {lng.toFixed(5)}</span>
              <span className="text-[11px] text-teal-600">
                {isAr
                  ? '(يمكنك النقر على الخريطة لضبط الإحداثيات بدقة)'
                  : '(Tip: click anywhere on the map below to fine-tune pin coordinates)'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleSaveLocation()}
              disabled={isBusy('save_office_location')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isAr ? 'حفظ الموقع في PostgreSQL' : 'Save Location to PostgreSQL'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Split Contact Cards + Live Interactive Google Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Office Contact Directory */}
        <div className="lg:col-span-5 space-y-3 max-h-[450px] overflow-y-auto pe-1">
          {visibleLocations.map((loc) => {
            const isSelected = activeLocation?.id === loc.id;
            const waClean = loc.whatsapp.replace(/[^0-9]/g, '');
            return (
              <div
                key={loc.id}
                onClick={() => setSelectedLocId(loc.id)}
                className={`eemp-light-card eemp-glass-surface p-4 rounded-2xl border cursor-pointer transition-all space-y-2.5 ${
                  isSelected
                    ? 'border-teal-600 bg-teal-50/50 dark:bg-teal-950/35'
                    : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-teal-500/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold text-teal-700 dark:text-teal-300 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5" />
                      <span>
                        {loc.roleLabel} · {loc.tenantSlug === '_platform' ? 'EEMP' : loc.tenantSlug}
                      </span>
                    </p>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50 mt-0.5">
                      {isAr ? loc.branchNameAr || loc.branchNameEn : loc.branchNameEn}
                    </h3>
                  </div>

                  {mode === 'portal' && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditorFor(loc);
                        }}
                        className="px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {isAr ? 'تعديل' : 'Edit'}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteLocation(loc.id);
                        }}
                        className="p-1 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-teal-600 shrink-0 mt-0.5" />
                  <span>
                    {loc.addressLine} — {loc.city}, {loc.country}
                  </span>
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 pt-1">
                  {loc.phone && (
                    <a
                      href={`tel:${loc.phone.replace(/\s+/g, '')}`}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1.5 hover:text-teal-700 dark:hover:text-teal-300 font-mono-tabular"
                    >
                      <Phone className="w-3 h-3 text-teal-600 shrink-0" />
                      <span>{loc.phone}</span>
                    </a>
                  )}
                  {loc.email && (
                    <a
                      href={`mailto:${loc.email}`}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1.5 hover:text-teal-700 dark:hover:text-teal-300 truncate"
                    >
                      <Mail className="w-3 h-3 text-teal-600 shrink-0" />
                      <span className="truncate">{loc.email}</span>
                    </a>
                  )}
                  <span className="inline-flex items-center gap-1.5 text-slate-500">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span>{loc.workingHours}</span>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                  {waClean && (
                    <a
                      href={`https://wa.me/${waClean}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>{isAr ? 'واتساب مباشر' : 'WhatsApp'}</span>
                    </a>
                  )}
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${loc.lat},${loc.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Navigation className="w-3 h-3 text-teal-600" />
                    <span>{isAr ? 'اتجاهات خرائط جوجل' : 'Google Maps Directions'}</span>
                  </a>
                </div>
              </div>
            );
          })}
        </div>

        {/* Live Interactive Google Map */}
        <div className="lg:col-span-7 eemp-light-card rounded-2xl overflow-hidden border border-slate-200/80 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 h-[450px] relative">
          {MAPS_API_KEY ? (
            <GoogleMap
              mapId="DEMO_MAP_ID"
              defaultCenter={mapCenter}
              defaultZoom={11}
              gestureHandling="greedy"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              onClick={(ev) => {
                if (showEditor && ev.detail.latLng) {
                  setLat(ev.detail.latLng.lat);
                  setLng(ev.detail.latLng.lng);
                }
              }}
              className="w-full h-full"
            >
              {activeLocation && (
                <MapCameraController lat={activeLocation.lat} lng={activeLocation.lng} zoom={12} />
              )}
              {visibleLocations.map((loc) => (
                <OfficeMapMarker
                  key={loc.id}
                  location={loc}
                  selected={activeLocation?.id === loc.id}
                  isAr={isAr}
                  onSelect={(chosen) => setSelectedLocId(chosen.id)}
                />
              ))}
            </GoogleMap>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-2">
              <MapPin className="w-8 h-8 text-teal-600" />
              <p className="text-sm font-bold text-slate-900 dark:text-slate-50">
                {isAr ? 'خريطة جوجل التفاعلية جاهزة للتفعيل' : 'Interactive Google Maps Ready'}
              </p>
              <p className="text-xs text-slate-500 max-w-sm">
                {isAr
                  ? 'اضبط مفتاح VITE_GOOGLE_MAPS_API_KEY لعرض الخريطة الحية والدبابيس التفاعلية.'
                  : 'Configure VITE_GOOGLE_MAPS_API_KEY to display live interactive map pins.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (!MAPS_API_KEY) {
    return content;
  }

  return (
    <APIProvider
      apiKey={MAPS_API_KEY}
      libraries={['marker', 'places']}
      language={isAr ? 'ar' : 'en'}
    >
      {content}
    </APIProvider>
  );
};
