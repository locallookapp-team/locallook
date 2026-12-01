import { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { renderToString } from 'react-dom/server';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { supabase } from '../supabaseClient';
import { useTheme } from '../components/ThemeContext';
import NotificationBell from '../components/NotificationBell'; 
import { CustomMapPin, CATEGORY_COLORS } from '../components/MapMarkers';
import { 
  MdSearch, MdTune, MdExpandMore, MdLocationOn, 
  MdStorefront, MdClose, MdStar, MdChevronLeft, 
  MdChevronRight, MdOutlineNearMe, MdDarkMode, MdLightMode, MdPersonOutline,
  MdGridView, MdRestaurant, MdShoppingCart, MdLocalHospital, 
  MdDirectionsCar, MdFaceRetouchingNatural, MdHotel, 
  MdHomeRepairService, MdAccountBalance, MdFastfood
} from "react-icons/md";

const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN || '';
if (MAPBOX_TOKEN) { mapboxgl.accessToken = MAPBOX_TOKEN; }

const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://locallook-api.onrender.com';

let globalStoreCache = [];

const TABLAS_MUNICIPALITIES = [
  { name: 'Odiongan', lat: 12.3985, lng: 121.9823 }, 
  { name: 'San Andres', lat: 12.5367, lng: 122.0163 }, 
  { name: 'Calatrava', lat: 12.6074, lng: 122.0628 }, 
  { name: 'San Agustin', lat: 12.5606, lng: 122.1331 }, 
  { name: 'Santa Maria', lat: 12.4334, lng: 122.1051 }, 
  { name: 'Alcantara', lat: 12.2570, lng: 122.0543 }, 
  { name: 'Looc', lat: 12.2605, lng: 121.9904 }, 
  { name: 'Ferrol', lat: 12.3216, lng: 121.9427 }, 
  { name: 'Santa Fe', lat: 12.1558, lng: 121.9959 } 
];

const calculateDistance = (lat1, lon1, lat2, lon2) => {
  const R = 6371; 
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon/2) * Math.sin(dLon/2);
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)));
};

const escapeHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const getCategoryIcon = (cat) => {
  switch(cat) {
    case 'All': return <MdGridView size={18} />;
    case 'Food & Dining': return <MdRestaurant size={18} />;
    case 'Grocery & Retail': return <MdShoppingCart size={18} />;
    case 'Health & Medical': return <MdLocalHospital size={18} />;
    case 'Automotive': return <MdDirectionsCar size={18} />;
    case 'Beauty & Personal Care': return <MdFaceRetouchingNatural size={18} />;
    case 'Travel & Accommodation': return <MdHotel size={18} />;
    case 'Home & Professional Services': return <MdHomeRepairService size={18} />;
    case 'Financial & Business': return <MdAccountBalance size={18} />;
    default: return <MdGridView size={18} />;
  };
};


export default function MapPage() {
  const mapContainer = useRef(null);
  const map = useRef(null);
  const markersRef = useRef({}); 
  const { isDarkMode, toggleDarkMode } = useTheme();
  
  // 🚀 REF: Tracks if the theme actually changed to stop double-loading
  const appliedThemeRef = useRef(isDarkMode ? 'dark' : 'light');
  
  const categoryScrollRef = useRef(null);
  const dragState = useRef({ isDown: false, startX: 0, scrollLeft: 0 });
  const animationRef = useRef(null); 
  
  const popupRef = useRef(new mapboxgl.Popup({ 
    offset: [0, -38], 
    anchor: 'bottom',
    closeButton: false, 
    closeOnClick: true 
  }));
  
  const [isMapLoaded, setIsMapLoaded] = useState(false);
  const [isDataLoaded, setIsDataLoaded] = useState(false);
  const [zoom, setZoom] = useState(16);

  const [stores, setStores] = useState(globalStoreCache);
  const [activeCategory, setActiveCategory] = useState('All');
  const [selectedStore, setSelectedStore] = useState(null);

  const selectedStoreRef = useRef(selectedStore);
  useEffect(() => { selectedStoreRef.current = selectedStore; }, [selectedStore]);

  const [activeLocation, setActiveLocation] = useState(TABLAS_MUNICIPALITIES[0]); 
  
  const [actualUserLocation, setActualUserLocation] = useState(null);
  const actualUserLocationRef = useRef(null);
  const headingRef = useRef(0);

  const [showPermissionModal, setShowPermissionModal] = useState(false);
  const [isLocationDropdownOpen, setIsLocationDropdownOpen] = useState(false);
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false); 
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false); 

  const [searchTerm, setSearchTerm] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState({ stores: [], items: [] });

  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [filters, setFilters] = useState({ distance: 10, minRating: 0, openNow: false });

  const [showLeftScroll, setShowLeftScroll] = useState(false);
  const [showRightScroll, setShowRightScroll] = useState(true);
  const [isLocating, setIsLocating] = useState(false);

  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [avatarError, setAvatarError] = useState(false);

  const location = useLocation();
  const [highlightedItemId, setHighlightedItemId] = useState(null);
  

  const navigate = useNavigate();
  
  const categories = [
    'All', 'Food & Dining', 'Grocery & Retail', 'Beauty & Personal Care', 
    'Health & Medical', 'Automotive', 'Travel & Accommodation', 
    'Home & Professional Services', 'Financial & Business'
  ];

  const bgColors = {
    primary: isDarkMode ? '#1E293B' : '#FFFFFF',
    secondary: isDarkMode ? '#0F172A' : '#F8FAFC',
    border: isDarkMode ? '#334155' : '#E2E8F0',
    textMain: isDarkMode ? '#F8FAFC' : '#0F172A',
    textMuted: isDarkMode ? '#94A3B8' : '#64748B',
    hover: isDarkMode ? '#334155' : '#F8FAFC',
  };

  const checkScrollArrows = () => {
    if (!categoryScrollRef.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = categoryScrollRef.current;
    setShowLeftScroll(scrollLeft > 0);
    setShowRightScroll(scrollLeft < scrollWidth - clientWidth - 5); 
  };

  useEffect(() => {
    checkScrollArrows();
    window.addEventListener('resize', checkScrollArrows);
    return () => window.removeEventListener('resize', checkScrollArrows);
  }, [categories]);

  // 🚀 NEW: Silent Auto-Locator for returning users
  useEffect(() => {
    if (navigator.permissions && navigator.geolocation) {
      navigator.permissions.query({ name: 'geolocation' }).then((result) => {
        if (result.state === 'granted') {
          requestOrientationPermission();
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const { longitude, latitude } = pos.coords;
              setActualUserLocation({ lat: latitude, lng: longitude });
              actualUserLocationRef.current = { lat: latitude, lng: longitude };
            },
            () => {},
            { enableHighAccuracy: true, timeout: 5000, maximumAge: 60000 }
          );
        }
      }).catch(() => {});
    }
  }, []);

  const updateUserMapSource = (lng, lat, heading, isVisible = true) => {
    if (map.current) {
      const source = map.current.getSource('user-location');
      if (source) {
        source.setData({
          type: 'Feature', 
          geometry: { type: 'Point', coordinates: [lng, lat] }, 
          properties: { heading: heading, opacity: isVisible ? 1 : 0 }
        });
      }
    }
  };

  // 🚀 FOOLPROOF SYNC: Guarantees the blue dot appears the exact second both the map and GPS are ready
  useEffect(() => {
    if (isDataLoaded && actualUserLocation && map.current) {
      if (map.current.getSource('user-location')) {
        updateUserMapSource(actualUserLocation.lng, actualUserLocation.lat, headingRef.current, true);
      }
    }
  }, [actualUserLocation, isDataLoaded]); 

  const handleDeviceOrientation = (e) => {
    let heading = null;
    if (e.webkitCompassHeading) {
      heading = e.webkitCompassHeading;
    } else if (e.alpha !== null) {
      heading = 360 - e.alpha; 
    }
    
    if (heading !== null && actualUserLocationRef.current) {
      headingRef.current = heading;
      updateUserMapSource(actualUserLocationRef.current.lng, actualUserLocationRef.current.lat, heading, true);
    }
  };

  const requestOrientationPermission = () => {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission()
        .then(permissionState => {
          if (permissionState === 'granted') window.addEventListener('deviceorientation', handleDeviceOrientation, true);
        })
        .catch(console.warn);
    } else {
      window.addEventListener('deviceorientationabsolute', handleDeviceOrientation, true);
    }
  };

  const handleLocateUser = () => {
    if (!navigator.geolocation || !map.current) return;

    setIsLocating(true);
    requestOrientationPermission();

    const handleSuccess = (pos) => {
      const { longitude, latitude } = pos.coords;
      setActualUserLocation({ lat: latitude, lng: longitude });
      actualUserLocationRef.current = { lat: latitude, lng: longitude };

      updateUserMapSource(longitude, latitude, headingRef.current, true);
      
      map.current.once('moveend', () => setIsLocating(false));
      map.current.flyTo({ center: [longitude, latitude], zoom: 18.5, pitch: 60, speed: 1.5 });
    };

    const handleError = (err) => {
      console.warn("High accuracy failed, falling back to basic location...", err.message);

      navigator.geolocation.getCurrentPosition(
        handleSuccess,
        (fallbackErr) => {
          setIsLocating(false);
          if (navigator.permissions) {
            navigator.permissions.query({ name: 'geolocation' }).then((result) => {
              if (result.state === 'denied') setShowPermissionModal(true); 
            });
          } else {
            if (fallbackErr.code === 1) setShowPermissionModal(true);
          }
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
      );
    };

    navigator.geolocation.getCurrentPosition(
      handleSuccess,
      handleError,
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
    );
  };

  const handleMouseDown = (e) => {
    dragState.current.isDown = true;
    if (categoryScrollRef.current) {
      categoryScrollRef.current.style.cursor = 'grabbing';
      dragState.current.startX = e.pageX - categoryScrollRef.current.offsetLeft;
      dragState.current.scrollLeft = categoryScrollRef.current.scrollLeft;
    }
  };
  const handleMouseLeave = () => {
    dragState.current.isDown = false;
    if (categoryScrollRef.current) categoryScrollRef.current.style.cursor = 'grab';
  };
  const handleMouseUp = () => {
    dragState.current.isDown = false;
    if (categoryScrollRef.current) categoryScrollRef.current.style.cursor = 'grab';
  };
  const handleMouseMove = (e) => {
    if (!dragState.current.isDown) return;
    e.preventDefault();
    if (categoryScrollRef.current) {
      const x = e.pageX - categoryScrollRef.current.offsetLeft;
      const walk = (x - dragState.current.startX) * 2; 
      categoryScrollRef.current.scrollLeft = dragState.current.scrollLeft - walk;
    }
  };

  useEffect(() => {
    const loadUser = async (currentSession) => {
      setSession(currentSession);
      setAvatarError(false);
      if (currentSession) {
        try {
          const res = await fetch(`${API_BASE_URL}/api/users/${currentSession.user.id}`);
          if (res.ok) setProfile(await res.json());
        } catch (err) { console.error(err); }
      } else {
        setProfile(null);
      }
    };

    supabase.auth.getSession().then(({ data: { session } }) => loadUser(session));

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      loadUser(newSession);
    });

    return () => authListener.subscription.unsubscribe();
  }, []);

  const userAvatar =
    session?.user?.user_metadata?.custom_avatar_url ||
    profile?.avatar_url ||
    session?.user?.user_metadata?.avatar_url ||
    session?.user?.user_metadata?.picture;

  const userInitial = (
    session?.user?.user_metadata?.full_name ||
    profile?.display_name ||
    session?.user?.email ||
    'U'
  ).charAt(0).toUpperCase();

  const fetchStoresInBounds = async (isInitialLoad = false) => {
    if (!map.current) {
      if (isInitialLoad) setIsDataLoaded(true);
      return [];
    }
    const b = map.current.getBounds();
    const minLng = b.getWest();
    const minLat = b.getSouth();
    const maxLng = b.getEast();
    const maxLat = b.getNorth();

    try {
      const res = await fetch(
        `${API_BASE_URL}/api/stores?minLng=${minLng}&minLat=${minLat}&maxLng=${maxLng}&maxLat=${maxLat}`
      );
      const data = res.ok ? await res.json() : [];
      const storeList = Array.isArray(data) ? data : [];

      if (storeList.length > 0) {
        const storeIds = storeList.map(s => s.id);
        const [reviewsRes, followersRes] = await Promise.all([
          supabase
            .from('reviews')
            .select('store_id, rating')
            .in('store_id', storeIds),
          supabase
            .from('store_followers')
            .select('store_id')
            .in('store_id', storeIds)
        ]);

        const reviewStats = {};
        if (!reviewsRes.error && reviewsRes.data) {
          reviewsRes.data.forEach(r => {
            if (!reviewStats[r.store_id]) reviewStats[r.store_id] = { sum: 0, count: 0 };
            reviewStats[r.store_id].sum += Number(r.rating) || 0;
            reviewStats[r.store_id].count += 1;
          });
        }

        const followerCounts = {};
        if (!followersRes.error && followersRes.data) {
          followersRes.data.forEach(f => {
            followerCounts[f.store_id] = (followerCounts[f.store_id] || 0) + 1;
          });
        }

        storeList.forEach(store => {
          const s = reviewStats[store.id];
          store.review_count = s ? s.count : 0;
          store.rating = s ? s.sum / s.count : 0;
          store.follower_count = followerCounts[store.id] || 0;
        });
      }

      globalStoreCache = storeList;
      setStores(globalStoreCache);
    } catch (err) {
      console.error('Error loading stores:', err);
    } finally {
      if (isInitialLoad) setIsDataLoaded(true);
    }
  };

  useEffect(() => {
    if (map.current || !mapContainer.current) return; 
    
    map.current = new mapboxgl.Map({
      container: mapContainer.current, 
      style: isDarkMode 
        ? 'mapbox://styles/locallook/cmuya47zw00gk01r7gs3thdzs'
        : 'mapbox://styles/locallook/cmqttzcqe004h01rc8ya580zb', 
      center: [activeLocation.lng, activeLocation.lat], 
      zoom: 16, 
      pitch: 60 
    });
    
    map.current.on('load', () => setIsMapLoaded(true));

    const updateMapState = () => {
      if (!map.current) return;
      const currentZoom = map.current.getZoom();
      setZoom(currentZoom);
      if (currentZoom < 16 && selectedStoreRef.current) {
        setSelectedStore(null);
      }
    };

    map.current.on('move', updateMapState);
    map.current.on('zoom', updateMapState);
    
    let fetchTimeout;
    map.current.on('moveend', () => {
      if (fetchTimeout) clearTimeout(fetchTimeout);
      fetchTimeout = setTimeout(() => fetchStoresInBounds(), 400);
    });

    map.current.on('render', () => {
      Object.entries(markersRef.current).forEach(([id, marker]) => {
        const lngLat = marker.getLngLat();
        if (lngLat) {
          const pos = map.current.project(lngLat);
          let zIndex = Math.round(pos.y * 10); 
          if (selectedStoreRef.current && selectedStoreRef.current.id === id) {
            zIndex += 100000;
          }
          marker.getElement().style.zIndex = zIndex;
        }
      });
    });

    // 🚀 FIXED: Safe Style Loader with Image Pre-check
    map.current.on('style.load', () => {
      fetchStoresInBounds(true).then(() => updateMapState());
      
      const savedLoc = actualUserLocationRef.current;
      const initialCoords = savedLoc ? [savedLoc.lng, savedLoc.lat] : [0, 0];
      const initialOpacity = savedLoc ? 1 : 0;
      const initialHeading = headingRef.current || 0;

      if (!map.current.getSource('user-location')) {
        map.current.addSource('user-location', {
          type: 'geojson',
          data: { type: 'Feature', geometry: { type: 'Point', coordinates: initialCoords }, properties: { heading: initialHeading, opacity: initialOpacity } }
        });
      }

      if (!map.current.getLayer('user-pulse')) {
        map.current.addLayer({
          id: 'user-pulse',
          type: 'circle',
          source: 'user-location',
          paint: {
            'circle-radius': 7,
            'circle-color': '#1877F2',
            'circle-opacity': 0,
            'circle-stroke-width': 1.5,
            'circle-stroke-color': '#1877F2',
            'circle-stroke-opacity': 0,
            'circle-pitch-alignment': 'map',
            'circle-radius-transition': { duration: 0 },
            'circle-opacity-transition': { duration: 0 },
            'circle-stroke-opacity-transition': { duration: 0 }
          }
        });
      }

      if (!map.current.getLayer('user-core')) {
        map.current.addLayer({
          id: 'user-core',
          type: 'circle',
          source: 'user-location',
          paint: {
            'circle-radius': 7,
            'circle-color': '#1877F2',
            'circle-stroke-width': 3,
            'circle-stroke-color': '#FFFFFF',
            'circle-pitch-alignment': 'map',
            'circle-opacity': ['get', 'opacity'],
            'circle-stroke-opacity': ['get', 'opacity']
          }
        });
      }

      const flashlightSvg = `
        <svg width="200" height="200" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <radialGradient id="grad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#1877F2" stop-opacity="0.5"/>
              <stop offset="100%" stop-color="#1877F2" stop-opacity="0.0"/>
            </radialGradient>
          </defs>
          <path d="M 100 100 L 29.3 29.3 A 100 100 0 0 1 170.7 29.3 Z" fill="url(#grad)"/>
        </svg>
      `;
      
      const img = new Image();
      img.onload = () => {
        if (!map.current) return;
        if (!map.current.hasImage('flashlight-icon')) {
          map.current.addImage('flashlight-icon', img);
        }
        if (map.current.getSource('user-location') && !map.current.getLayer('user-flashlight')) {
          map.current.addLayer({
            id: 'user-flashlight',
            type: 'symbol',
            source: 'user-location',
            layout: {
              'icon-image': 'flashlight-icon',
              'icon-pitch-alignment': 'map',
              'icon-rotation-alignment': 'map',
              'icon-rotate': ['get', 'heading'],
              'icon-allow-overlap': true,
              'icon-ignore-placement': true
            },
            paint: { 'icon-opacity': ['get', 'opacity'] }
          }, 'user-pulse'); 
        }
      };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(flashlightSvg);

      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      const isVisible = ['==', ['get', 'opacity'], 1];
      const PULSE_DURATION = 4000;
      const PULSE_ACTIVE = 0.75;
      const PULSE_MIN_RADIUS = 7;
      const PULSE_MAX_RADIUS = 52;

      const animateMarker = (timestamp) => {
        if (!map.current || !map.current.getLayer('user-pulse')) return;

        const cycle = (timestamp % PULSE_DURATION) / PULSE_DURATION;
        let radius = PULSE_MIN_RADIUS;
        let opacity = 0;

        if (cycle < PULSE_ACTIVE) {
          const progress = cycle / PULSE_ACTIVE; 
          const eased = 1 - Math.pow(1 - progress, 2);
          radius = PULSE_MIN_RADIUS + (PULSE_MAX_RADIUS - PULSE_MIN_RADIUS) * eased;
          const fadeIn = Math.min(progress / 0.1, 1);
          const fadeOut = 1 - Math.pow(progress, 1.5);
          opacity = fadeIn * fadeOut;
        }

        map.current.setPaintProperty('user-pulse', 'circle-radius', radius);
        map.current.setPaintProperty('user-pulse', 'circle-opacity', ['case', isVisible, opacity * 0.25, 0]);
        map.current.setPaintProperty('user-pulse', 'circle-stroke-opacity', ['case', isVisible, opacity, 0]);

        animationRef.current = requestAnimationFrame(animateMarker);
      };

      animationRef.current = requestAnimationFrame(animateMarker);
    });

    return () => { 
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      window.removeEventListener('deviceorientation', handleDeviceOrientation, true);
      window.removeEventListener('deviceorientationabsolute', handleDeviceOrientation, true);
      if (map.current) { map.current.remove(); map.current = null; } 
    };
  }, []);

  // 🚀 FIXED: Prevent redundant style reloads on initial refresh
  useEffect(() => {
    if (!map.current || !isMapLoaded) return;
    
    const currentTheme = isDarkMode ? 'dark' : 'light';
    if (appliedThemeRef.current === currentTheme) return; 
    
    appliedThemeRef.current = currentTheme;
    const targetStyle = isDarkMode 
      ? 'mapbox://styles/locallook/cmuya47zw00gk01r7gs3thdzs'
      : 'mapbox://styles/locallook/cmqttzcqe004h01rc8ya580zb';
      
    map.current.setStyle(targetStyle);
  }, [isDarkMode, isMapLoaded]);

  useEffect(() => {
    if (!mapContainer.current) return;
    const resizeObserver = new ResizeObserver(() => {
      if (map.current) map.current.resize();
    });
    resizeObserver.observe(mapContainer.current);
    return () => resizeObserver.disconnect();
  }, []);

  const handleLocationSelect = (loc) => {
    setActiveLocation(loc);
    setIsLocationDropdownOpen(false); 
    setIsLocationModalOpen(false);    
    if (map.current) {
      map.current.flyTo({ center: [loc.lng, loc.lat], zoom: 16, speed: 1.2, essential: true });
    }
  };

  useEffect(() => {
    if (!searchTerm.trim()) {
      setSearchResults({ stores: [], items: [] });
      setIsSearching(false);
      return;
    }

    setIsSearching(true); // <-- Move this here so it triggers immediately on keystroke
    let isCancelled = false;

    const delayDebounceFn = setTimeout(async () => {
      try {
        const sanitized = searchTerm.trim().replace(/[%_,]/g, '');
        if (!sanitized) {
          if (!isCancelled) {
            setSearchResults({ stores: [], items: [] });
            setIsSearching(false);
          }
          return;
        }

        const [storeRes, itemRes] = await Promise.all([
          supabase
            .from('stores')
            .select('id, store_name, store_category, industry, lat, lng, is_open, logo_url, cover_image_url')
            .or(`store_name.ilike.%${sanitized}%,industry.ilike.%${sanitized}%,store_category.ilike.%${sanitized}%`)
            .limit(5),
          supabase
            .from('items')
            .select('id, store_id, item_name, price, image_url, stores(id, store_name, store_category, industry, lat, lng, is_open, logo_url, cover_image_url)')
            .ilike('item_name', `%${sanitized}%`)
            .limit(4)
        ]);

        if (!isCancelled) {
          setSearchResults({
            stores: storeRes.error ? [] : (storeRes.data || []),
            items: itemRes.error ? [] : (itemRes.data || [])
          });
        }
      } catch (error) {
        console.error(error);
      } finally {
        if (!isCancelled) setIsSearching(false);
      }
    }, 300);

    return () => {
      isCancelled = true;
      clearTimeout(delayDebounceFn);
    };
  }, [searchTerm]);

  const handleSearchResultClick = (target, type = 'store') => {
    setIsSearchFocused(false);
    setSearchTerm('');

    if (type === 'item') {
      const storeId = target.stores?.id || target.store_id;
      if (storeId) {
        navigate(`/store/${storeId}?item=${target.id}`, {
          state: { targetItemId: target.id }
        });
      }
      return;
    }

    if (target?.id) {
      navigate(`/store/${target.id}`);
    }
  };

  const mapStores = useMemo(() => {
    if (!Array.isArray(stores)) return [];
    const distanceBase = actualUserLocation || activeLocation;
    return stores.filter(store => {
      if (!store.lat || !store.lng) return false;
      if (activeCategory !== 'All' && store.store_category !== activeCategory) return false;
      if (calculateDistance(distanceBase.lat, distanceBase.lng, store.lat, store.lng) > filters.distance) return false;
      if (filters.openNow && store.is_open === false) return false;
      if (filters.minRating > 0 && (store.rating || 0) < filters.minRating) return false;
      return true;
    });
  }, [stores, activeCategory, filters, activeLocation, actualUserLocation]);

  useEffect(() => {
    if (!map.current || !isMapLoaded) return;

    const currentMarkerIds = new Set(mapStores.map(s => s.id));
    const isZoomedOut = zoom < 15.5; 

    Object.keys(markersRef.current).forEach(id => {
      if (!currentMarkerIds.has(id.toString())) {
        markersRef.current[id].remove();
        delete markersRef.current[id];
      }
    });

    mapStores.forEach(store => {
      const id = store.id;
      const lat = store.lat;
      const lng = store.lng;

      const htmlString = renderToString(
        <CustomMapPin 
          category={store.store_category} 
          industry={store.industry} 
          storeName={store.store_name} 
          showLabel={zoom >= 16.5} 
          isDotMode={isZoomedOut} 
          size={30} 
          isOpen={store.is_open} 
          isDarkMode={isDarkMode}
        />
      );

      if (!markersRef.current[id]) {
        const el = document.createElement('div');
        el.style.cursor = 'pointer';
        el.innerHTML = htmlString;

        el.onclick = (e) => {
          e.stopPropagation();
          setSelectedStore(store);
          map.current.flyTo({ center: [lng, lat], zoom: 18.5, duration: 1000, offset: [0, 160] });
        };

        const marker = new mapboxgl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat([lng, lat])
          .addTo(map.current);
          
        markersRef.current[id] = marker;
      } else {
        const existingEl = markersRef.current[id].getElement();
        if (existingEl.innerHTML !== htmlString) {
           existingEl.innerHTML = htmlString;
        }
      }
    });
  }, [mapStores, isMapLoaded, zoom, selectedStore, isDarkMode]);

  useEffect(() => {
    if (!map.current) return;
    const onPopupClose = () => setSelectedStore(null);

    if (selectedStore) {
      const distanceBase = actualUserLocation || activeLocation;
      const dist = calculateDistance(distanceBase.lat, distanceBase.lng, selectedStore.lat, selectedStore.lng).toFixed(2);
      
      const isOpen = selectedStore.is_open;
      const categoryColor = CATEGORY_COLORS[selectedStore.store_category] || '#1E293B';
      
      const rating = selectedStore.rating || 0;
      const reviewCount = selectedStore.review_count || 0;

      const popupBg = isDarkMode ? '#1E293B' : '#FFFFFF';
      const popupText = isDarkMode ? '#F8FAFC' : '#0F172A';
      const popupSub = isDarkMode ? '#94A3B8' : '#64748B';
      const popupBorder = isDarkMode ? '#334155' : '#E2E8F0';

      const rawCover = selectedStore.cover_image_url || selectedStore.cover_url || selectedStore.image_url;
      const coverImage = rawCover ? encodeURI(rawCover).replace(/'/g, '%27') : '';

      const headerContent = coverImage
        ? `background-image: url('${coverImage}'); background-size: cover; background-position: center;`
        : `background: linear-gradient(135deg, ${categoryColor} 0%, ${categoryColor}CC 100%); display: flex; align-items: center; justify-content: center;`;

      const fallbackIcon = !coverImage
        ? `<svg width="36" height="36" viewBox="0 0 24 24" fill="rgba(255,255,255,0.45)"><path d="M20 4H4v2h16V4zm1 10v-2l-1-5H4l-1 5v2h1v6h10v-6h4v6h2v-6h1zm-9 4H6v-4h6v4z"/></svg>`
        : '';

      const div = document.createElement('div');
      
      div.innerHTML = `
        <div style="font-family: 'Plus Jakarta Sans', sans-serif; width: 240px; display: flex; flex-direction: column; box-sizing: border-box; overflow: hidden; background-color: ${popupBg}; border-radius: 12px;">
          <div style="width: 100%; height: 90px; ${headerContent} border-bottom: 1px solid ${popupBorder}; position: relative;">
            ${fallbackIcon}
            <div style="position: absolute; top: 10px; right: 10px; background-color: rgba(15, 23, 42, 0.35); backdrop-filter: blur(12px) saturate(160%); -webkit-backdrop-filter: blur(12px) saturate(160%); border: 1px solid rgba(255, 255, 255, 0.28); padding: 4px 9px; border-radius: 8px; display: flex; align-items: center; gap: 6px; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);">
              ${isOpen ? `
                <span style="position: relative; display: flex; width: 6px; height: 6px;">
                  <span style="position: absolute; display: inline-flex; height: 100%; width: 100%; border-radius: 50%; background-color: #34D399; opacity: 0.8; animation: ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite;"></span>
                  <span style="position: relative; display: inline-flex; border-radius: 50%; width: 6px; height: 6px; background-color: #34D399; box-shadow: 0 0 6px rgba(52, 211, 153, 0.9);"></span>
                </span>
              ` : ''}
              <span style="font-size: 10px; font-weight: 900; letter-spacing: 0.5px; color: ${isOpen ? '#FFFFFF' : '#F1F5F9'}; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);">
                ${isOpen ? 'OPEN' : 'CLOSED'}
              </span>
            </div>
          </div>
          
          <div style="padding: 10px 12px; box-sizing: border-box; width: 100%;">
            <h3 style="margin: 0 0 2px 0; font-size: 14px; font-weight: 800; color: ${popupText}; white-space: nowrap; text-overflow: ellipsis; overflow: hidden;">
              ${escapeHtml(selectedStore.store_name)}
            </h3>
            <div style="font-size: 11px; color: ${popupSub}; font-weight: 600; margin-bottom: 8px; white-space: nowrap; text-overflow: ellipsis; overflow: hidden;">
              ${escapeHtml(selectedStore.industry || selectedStore.store_category)}
            </div>
            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; font-size: 11px;">
              ${reviewCount > 0 ? `
                <div style="display: flex; align-items: center; gap: 4px;">
                  <span style="color: #F59E0B; font-size: 13px;">★</span>
                  <span style="color: ${popupText}; font-weight: 800;">${rating.toFixed(1)}</span>
                  <span style="color: ${popupSub}; font-weight: 500;">(${reviewCount})</span>
                </div>
              ` : `<span style="color: #94A3B8; font-weight: 600; font-style: italic;">No reviews yet</span>`}
              <div style="color: ${popupSub}; font-weight: 700; display: flex; align-items: center; gap: 3px; flex-shrink: 0;">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/></svg>
                ${dist} km
              </div>
            </div>
            
            <button id="view-store-btn" style="width: 100%; display: flex; align-items: center; justify-content: center; gap: 6px; background: var(--brand-primary); color: white; border: none; outline: none; -webkit-tap-highlight-color: transparent; padding: 8px; border-radius: 8px; font-weight: 800; font-size: 12px; cursor: pointer; transition: background-color 0.2s;">
              Visit Store
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
            </button>
          </div>
        </div>
      `;
      

      setTimeout(() => {
        const btn = document.getElementById('view-store-btn');
        if(btn) btn.onclick = () => navigate(`/store/${selectedStore.id}`);
      }, 0);

      popupRef.current.setLngLat([Number(selectedStore.lng), Number(selectedStore.lat)]).setDOMContent(div).addTo(map.current);
      popupRef.current.on('close', onPopupClose);
    } else {
      popupRef.current.remove();
    }
    return () => popupRef.current.off('close', onPopupClose);
  }, [selectedStore, navigate, actualUserLocation, activeLocation, isDarkMode]);

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');
        * { font-family: 'Plus Jakarta Sans', sans-serif; -webkit-tap-highlight-color: transparent; }
        
        button:focus { outline: none !important; box-shadow: none !important; }
        .mapboxgl-map { user-select: none !important; -webkit-user-select: none !important; }
        .mapboxgl-popup { z-index: 800001 !important; user-select: none !important; -webkit-user-select: none !important; }
        .mapboxgl-popup-tip { display: none !important; }
        .mapboxgl-popup-content { border-radius: 12px !important; padding: 0 !important; overflow: hidden !important; box-shadow: 0 10px 25px rgba(0,0,0,0.15) !important; border: none !important; background: transparent !important; }
        .mapboxgl-ctrl-logo, .mapboxgl-ctrl-attrib { display: none !important; }
        .custom-scrollbar::-webkit-scrollbar { display: none; }

        .desktop-ui { display: block; }
        .mobile-ui-block { display: none; }
        .mobile-ui-flex { display: none; }

        @keyframes ping { 75%, 100% { transform: scale(2); opacity: 0; }}

        @media (max-width: 768px) {
          .desktop-ui { display: none !important; }
          .mobile-ui-block { display: block !important; }
          .mobile-ui-flex { display: flex !important; }
        }
      `}</style>
{/* 🚀 PERMISSION DENIED MODAL */}
      {showPermissionModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: isDarkMode ? 'rgba(15, 23, 42, 0.7)' : 'rgba(15, 23, 42, 0.4)', backdropFilter: 'blur(4px)', zIndex: 999999, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <div style={{ backgroundColor: bgColors.primary, padding: '24px', borderRadius: '24px', width: '90%', maxWidth: '340px', boxShadow: '0 20px 40px rgba(0,0,0,0.15)', textAlign: 'center' }}>
            <div style={{ width: '56px', height: '56px', backgroundColor: 'rgba(239, 68, 68, 0.1)', borderRadius: '50%', display: 'flex', justifyContent: 'center', alignItems: 'center', margin: '0 auto 16px auto' }}>
              <MdLocationOn size={32} color="var(--danger, #EF4444)" />
            </div>
            <h3 style={{ margin: '0 0 12px 0', fontSize: '18px', fontWeight: '800', color: bgColors.textMain }}>Location Access Disabled</h3>
            <p style={{ margin: '0 0 24px 0', fontSize: '14px', color: bgColors.textMuted, lineHeight: '1.5', fontWeight: '500' }}>
              To show nearby stores, LocalLook needs access to your location. <br/><br/>
              Please enable location services in your device or browser settings, and try again.
            </p>
            <button onClick={() => setShowPermissionModal(false)} style={{ width: '100%', padding: '14px', backgroundColor: 'var(--brand-primary)', color: '#FFFFFF', border: 'none', borderRadius: '12px', fontWeight: '800', fontSize: '15px', cursor: 'pointer', boxShadow: '0 4px 12px rgba(24, 119, 242, 0.2)' }}>
              Got it
            </button>
          </div>
        </div>
      )}
      
      {/* 🚀 SHARED FILTERS MODAL */}
      {isFilterOpen && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: isDarkMode ? 'rgba(15, 23, 42, 0.7)' : 'rgba(15, 23, 42, 0.4)', backdropFilter: 'blur(4px)', zIndex: 999999, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <div style={{ backgroundColor: bgColors.primary, padding: '24px', borderRadius: '24px', width: '90%', maxWidth: '380px', maxHeight: '85vh', overflowY: 'auto', boxShadow: '0 20px 40px rgba(0,0,0,0.1)' }}>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '800', color: bgColors.textMain }}>Filters</h3>
              <button onClick={() => setIsFilterOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: bgColors.textMuted }}><MdClose size={22} /></button>
            </div>

            <div className="mobile-ui-block" style={{ marginBottom: '24px' }}>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: bgColors.textMuted, marginBottom: '8px' }}>Category</label>
              <div style={{ position: 'relative' }}>
                <button 
                  onClick={() => setIsCategoryDropdownOpen(!isCategoryDropdownOpen)}
                  style={{ width: '100%', padding: '12px 16px', borderRadius: '12px', border: `1px solid ${bgColors.border}`, backgroundColor: bgColors.primary, display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', fontSize: '14px', fontWeight: '700', color: bgColors.textMain }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ color: 'var(--brand-primary)' }}>{getCategoryIcon(activeCategory)}</span> {activeCategory}
                  </div>
                  <MdExpandMore size={20} color={bgColors.textMuted} style={{ transform: isCategoryDropdownOpen ? 'rotate(180deg)' : 'none', transition: '0.2s' }} />
                </button>
                
                {isCategoryDropdownOpen && (
                  <div className="custom-scrollbar" style={{ position: 'absolute', top: '100%', left: 0, right: 0, marginTop: '8px', backgroundColor: bgColors.primary, border: `1px solid ${bgColors.border}`, borderRadius: '12px', boxShadow: '0 10px 25px rgba(0,0,0,0.1)', zIndex: 10, maxHeight: '200px', overflowY: 'auto' }}>
                    {categories.map(cat => (
                      <div 
                        key={cat}
                        onClick={() => { setActiveCategory(cat); setIsCategoryDropdownOpen(false); }}
                        style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', borderBottom: `1px solid ${bgColors.secondary}`, backgroundColor: activeCategory === cat ? (isDarkMode ? '#1E3A8A' : '#EFF6FF') : 'transparent', color: activeCategory === cat ? 'var(--brand-primary)' : bgColors.textMain, fontWeight: '600', fontSize: '13px' }}
                      >
                        <div style={{ color: activeCategory === cat ? 'var(--brand-primary)' : bgColors.textMuted }}>{getCategoryIcon(cat)}</div>
                        {cat}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div style={{ marginBottom: '24px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                <label style={{ fontSize: '13px', fontWeight: '700', color: bgColors.textMuted }}>Distance Radius</label>
                <span style={{ fontSize: '13px', fontWeight: '800', color: 'var(--brand-primary)' }}>{filters.distance} km</span>
              </div>
              <input type="range" min="1" max="50" value={filters.distance} onChange={(e) => setFilters({...filters, distance: Number(e.target.value)})} style={{ width: '100%', accentColor: 'var(--brand-primary)' }} />
              <div style={{ fontSize: '11px', color: bgColors.textMuted, marginTop: '4px' }}>
                {actualUserLocation ? 'Searching from your current location' : `Searching from ${activeLocation.name}`}</div>
              </div>

            <div style={{ marginBottom: '24px' }}>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: bgColors.textMuted, marginBottom: '8px' }}>Minimum Rating</label>
              <div style={{ display: 'flex', gap: '8px' }}>
                {[0, 3, 4, 5].map(rating => (
                  <button key={rating} onClick={() => setFilters({...filters, minRating: rating})} style={{ flex: 1, padding: '10px 0', borderRadius: '12px', border: filters.minRating === rating ? '2px solid var(--brand-primary)' : `1px solid ${bgColors.border}`, backgroundColor: filters.minRating === rating ? (isDarkMode ? '#1E3A8A' : '#EFF6FF') : bgColors.primary, color: filters.minRating === rating ? (isDarkMode ? '#60A5FA' : 'var(--brand-primary)') : bgColors.textMuted, fontWeight: '800', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
                    {rating === 0 ? 'Any' : <>{rating}+ <MdStar size={16} /></>}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '28px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '14px', fontWeight: '700', color: bgColors.textMain }}>Open Now</label>
                <span style={{ fontSize: '12px', color: bgColors.textMuted }}>Hide closed businesses</span>
              </div>
              <div onClick={() => setFilters({...filters, openNow: !filters.openNow})} style={{ width: '50px', height: '28px', backgroundColor: filters.openNow ? 'var(--success)' : bgColors.border, borderRadius: '14px', position: 'relative', cursor: 'pointer', transition: 'background-color 0.2s' }}>
                <div style={{ width: '24px', height: '24px', backgroundColor: '#FFFFFF', borderRadius: '50%', position: 'absolute', top: '2px', left: filters.openNow ? '24px' : '2px', transition: 'left 0.2s', boxShadow: '0 2px 4px rgba(0,0,0,0.1)' }} />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                onClick={() => {
                  setFilters({ distance: 10, minRating: 0, openNow: false });
                  setActiveCategory('All');
                }}
                style={{ padding: '14px 18px', backgroundColor: bgColors.secondary, color: bgColors.textMain, border: `1px solid ${bgColors.border}`, borderRadius: '12px', fontWeight: '800', fontSize: '14px', cursor: 'pointer' }}
              >
                Reset
              </button>
              <button
                onClick={() => setIsFilterOpen(false)}
                style={{ flex: 1, padding: '14px', backgroundColor: 'var(--brand-primary)', color: '#FFFFFF', border: 'none', borderRadius: '12px', fontWeight: '800', fontSize: '15px', cursor: 'pointer', boxShadow: '0 4px 12px rgba(24, 119, 242, 0.2)' }}
              >
                Show {mapStores.length} Results
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🚀 SHARED LOCATION MODAL */}
      {isLocationModalOpen && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: isDarkMode ? 'rgba(15, 23, 42, 0.7)' : 'rgba(15, 23, 42, 0.4)', backdropFilter: 'blur(4px)', zIndex: 999999, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <div style={{ backgroundColor: bgColors.primary, padding: '24px', borderRadius: '24px', width: '90%', maxWidth: '360px', boxShadow: '0 20px 40px rgba(0,0,0,0.1)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '800', color: bgColors.textMain }}>Select Location</h3>
              <button onClick={() => setIsLocationModalOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: bgColors.textMuted }}><MdClose size={22} /></button>
            </div>
            <div className="custom-scrollbar" style={{ maxHeight: '60vh', overflowY: 'auto', margin: '0 -10px', padding: '0 10px' }}>
              {TABLAS_MUNICIPALITIES.map(loc => (
                <div key={loc.name} onClick={() => handleLocationSelect(loc)} style={{ padding: '16px', fontSize: '15px', fontWeight: '700', cursor: 'pointer', borderBottom: `1px solid ${bgColors.secondary}`, color: activeLocation.name === loc.name ? 'var(--brand-primary)' : bgColors.textMain, backgroundColor: activeLocation.name === loc.name ? (isDarkMode ? '#1E3A8A' : '#EFF6FF') : 'transparent', borderRadius: '12px', marginBottom: '4px', transition: 'background-color 0.2s' }}>
                  <div style={{display: 'flex', alignItems: 'center', gap: '12px'}}><MdLocationOn size={22} color={activeLocation.name === loc.name ? 'var(--brand-primary)' : bgColors.textMuted} />{loc.name}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Main Map Container */}
      <div style={{ position: 'relative', height: '100%', width: '100%', backgroundColor: bgColors.secondary, overflow: 'hidden' }}>
        <div ref={mapContainer} style={{ position: 'absolute', inset: 0 }} />

        {/* ========================================================= */}
        {/* 💻 DESKTOP UI: TOP BAR & FILTERS                          */}
        {/* ========================================================= */}
        <div className="desktop-ui" style={{ position: 'absolute', top: 0, left: 0, right: 0, pointerEvents: 'none', zIndex: 900000 }}>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '20px 24px 10px 36px', width: '100%', boxSizing: 'border-box' }}>
            <div style={{ position: 'relative', flexGrow: 1, pointerEvents: 'auto' }}>
              <div style={{ display: 'flex', alignItems: 'center', backgroundColor: bgColors.primary, border: isSearchFocused ? '2px solid var(--brand-primary)' : `1px solid ${bgColors.border}`, borderRadius: '12px', padding: '0 14px', height: '42px', boxShadow: isSearchFocused ? '0 0 0 4px rgba(24,119,242,0.1)' : '0 4px 15px rgba(0,0,0,0.08)', transition: 'all 0.2s' }}>
                <MdSearch size={20} color={isSearchFocused ? 'var(--brand-primary)' : bgColors.textMuted} />
                <input
                  type="text"
                  placeholder="Search places, products or services..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onFocus={() => setIsSearchFocused(true)}
                  style={{ border: 'none', backgroundColor: 'transparent', flexGrow: 1, outline: 'none', fontSize: '16px', color: bgColors.textMain, marginLeft: '10px', fontWeight: '500', height: '100%' }}
                />
                {searchTerm && (
                  <button type="button" onClick={() => setSearchTerm('')} aria-label="Clear search" style={{ background: 'none', border: 'none', color: bgColors.textMuted, cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '4px' }}>
                    <MdClose size={18} />
                  </button>
                )}
              </div>

              {isSearchFocused && searchTerm.trim().length > 0 && (
                <>
                  <div onClick={() => setIsSearchFocused(false)} style={{ position: 'fixed', inset: 0, zIndex: 999997 }} />
                  <div
                    className="custom-scrollbar"
                    onMouseDown={(e) => e.stopPropagation()}
                    style={{ position: 'absolute', top: '100%', left: 0, right: 0, marginTop: '6px', backgroundColor: bgColors.primary, border: `1px solid ${bgColors.border}`, borderRadius: '14px', boxShadow: '0 15px 35px rgba(0,0,0,0.2)', zIndex: 999998, overflowY: 'auto', maxHeight: '340px', padding: '8px 0' }}
                  >
                    {isSearching && searchResults.stores.length === 0 && searchResults.items.length === 0 ? (
                      <div style={{ padding: '16px', textAlign: 'center', color: bgColors.textMuted, fontSize: '13px', fontWeight: '600' }}>
                        Searching...
                      </div>
                    ) : searchResults.stores.length === 0 && searchResults.items.length === 0 ? (
                      <div style={{ padding: '16px', textAlign: 'center', color: bgColors.textMuted, fontSize: '13px' }}>
                        No results found for "{searchTerm}"
                      </div>
                    ) : (
                      <>
                        {searchResults.stores.length > 0 && (
                          <div style={{ paddingBottom: searchResults.items.length > 0 ? '8px' : '0' }}>
                            <div style={{ padding: '6px 14px', fontSize: '10px', fontWeight: '900', color: bgColors.textMuted, letterSpacing: '0.5px', textTransform: 'uppercase' }}>Stores</div>
                            {searchResults.stores.map(store => {
                              const storeThumb = store.logo_url || store.cover_image_url;
                              return (
                                <div
                                  key={store.id}
                                  onClick={() => handleSearchResultClick(store, 'store')}
                                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = bgColors.hover}
                                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                                  style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 14px', cursor: 'pointer', transition: 'background-color 0.15s' }}
                                >
                                  {storeThumb ? (
                                    <img
                                      src={storeThumb}
                                      alt={store.store_name}
                                      style={{ width: '38px', height: '38px', borderRadius: '50%', objectFit: 'cover', border: `1px solid ${bgColors.border}`, flexShrink: 0, backgroundColor: bgColors.secondary }}
                                    />
                                  ) : (
                                    <div style={{ width: '38px', height: '38px', borderRadius: '50%', backgroundColor: isDarkMode ? 'rgba(59, 130, 246, 0.16)' : '#EFF6FF', border: `1px solid ${bgColors.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                      <MdStorefront size={19} color="var(--brand-primary)" />
                                    </div>
                                  )}
                                  <div style={{ minWidth: 0, flex: 1 }}>
                                    <div style={{ fontSize: '14px', fontWeight: '800', color: bgColors.textMain, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                      {store.store_name}
                                    </div>
                                    <div style={{ fontSize: '12px', color: bgColors.textMuted, fontWeight: '500', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                      {store.industry || store.store_category}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {searchResults.items.length > 0 && (
                          <div style={{ borderTop: searchResults.stores.length > 0 ? `1px solid ${bgColors.border}` : 'none', paddingTop: searchResults.stores.length > 0 ? '8px' : '0' }}>
                            <div style={{ padding: '6px 14px', fontSize: '10px', fontWeight: '900', color: bgColors.textMuted, letterSpacing: '0.5px', textTransform: 'uppercase' }}>Menu Items & Products</div>
                            {searchResults.items.map(item => (
                              <div
                                key={item.id}
                                onClick={() => handleSearchResultClick(item, 'item')}
                                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = bgColors.hover}
                                onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '10px 14px', cursor: 'pointer', transition: 'background-color 0.15s' }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                                  {item.image_url ? (
                                    <img
                                      src={item.image_url}
                                      alt={item.item_name}
                                      style={{ width: '38px', height: '38px', borderRadius: '10px', objectFit: 'cover', border: `1px solid ${bgColors.border}`, flexShrink: 0, backgroundColor: bgColors.secondary }}
                                    />
                                  ) : (
                                    <div style={{ width: '38px', height: '38px', borderRadius: '10px', backgroundColor: isDarkMode ? 'rgba(59, 130, 246, 0.16)' : '#EFF6FF', border: `1px solid ${bgColors.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                      <MdFastfood size={18} color="var(--brand-primary)" />
                                    </div>
                                  )}
                                  <div style={{ minWidth: 0, flex: 1 }}>
                                    <div style={{ fontSize: '13.5px', fontWeight: '800', color: bgColors.textMain, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                      {item.item_name}
                                    </div>
                                    <div style={{ fontSize: '11.5px', color: bgColors.textMuted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                      Available at {item.stores?.store_name}
                                    </div>
                                  </div>
                                </div>

                                <span style={{ fontSize: '13px', fontWeight: '800', color: isDarkMode ? '#60A5FA' : 'var(--brand-primary)', backgroundColor: isDarkMode ? 'rgba(59, 130, 246, 0.15)' : '#EFF6FF', padding: '4px 10px', borderRadius: '8px', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
                                  ₱{Number(item.price).toFixed(2)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
            
            <div style={{ position: 'relative', pointerEvents: 'auto', minWidth: '180px' }}>
              <div onClick={() => setIsLocationDropdownOpen(!isLocationDropdownOpen)} style={{ display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: bgColors.primary, border: `1px solid ${bgColors.border}`, borderRadius: '12px', padding: '0 16px', height: '42px', cursor: 'pointer', boxShadow: '0 4px 15px rgba(0,0,0,0.08)', userSelect: 'none' }}>
                <MdLocationOn size={18} color="var(--brand-primary)" />
                <span style={{ fontSize: '13.5px', fontWeight: '700', color: bgColors.textMain, flexGrow: 1 }}>{activeLocation.name}</span>
                <MdExpandMore size={20} color={bgColors.textMuted} style={{ transform: isLocationDropdownOpen ? 'rotate(180deg)' : 'rotate(0deg)' }} />
              </div>
              {isLocationDropdownOpen && (
                <>
                  <div onClick={() => setIsLocationDropdownOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 999997 }} />
                  <div style={{ position: 'absolute', top: '100%', right: 0, left: 0, marginTop: '8px', backgroundColor: bgColors.primary, border: `1px solid ${bgColors.border}`, borderRadius: '12px', boxShadow: '0 15px 35px rgba(0,0,0,0.15)', zIndex: 999998, overflow: 'hidden' }}>
                    <div className="custom-scrollbar" style={{ maxHeight: '280px', overflowY: 'auto' }}>
                      {TABLAS_MUNICIPALITIES.map(loc => (
                        <div key={loc.name} onClick={() => handleLocationSelect(loc)} style={{ padding: '12px 16px', fontSize: '13px', fontWeight: '600', cursor: 'pointer', borderBottom: `1px solid ${bgColors.secondary}`, color: activeLocation.name === loc.name ? 'var(--brand-primary)' : bgColors.textMuted, backgroundColor: activeLocation.name === loc.name ? (isDarkMode ? '#1E3A8A' : '#EFF6FF') : 'transparent' }}>{loc.name}</div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div style={{ pointerEvents: 'auto' }}>
              <div onClick={toggleDarkMode} style={{ width: '76px', height: '42px', backgroundColor: bgColors.primary, border: `1px solid ${bgColors.border}`, borderRadius: '24px', display: 'flex', alignItems: 'center', position: 'relative', cursor: 'pointer', boxShadow: '0 4px 15px rgba(0,0,0,0.08)', padding: '4px', boxSizing: 'border-box' }}>
                <div style={{ position: 'absolute', width: '32px', height: '32px', backgroundColor: 'var(--brand-primary)', borderRadius: '50%', left: isDarkMode ? '40px' : '4px', transition: 'left 0.3s cubic-bezier(0.4, 0, 0.2, 1)', zIndex: 1 }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', position: 'relative', zIndex: 2, padding: '0 6px' }}>
                  <MdLightMode size={20} color={!isDarkMode ? '#FFFFFF' : bgColors.textMuted} />
                  <MdDarkMode size={20} color={isDarkMode ? '#FFFFFF' : bgColors.textMuted} />
                </div>
              </div>
            </div>
            
            <div style={{ pointerEvents: 'auto', display: 'flex', alignItems: 'center' }}>
              <NotificationBell session={session} isSidebarMode={false} />
            </div>
            
            <div style={{ pointerEvents: 'auto' }}>
              {session ? (
                <div
                  onClick={() => navigate('/profile')}
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '50%',
                    backgroundColor: !userAvatar || avatarError ? 'rgba(37, 99, 235, 0.1)' : bgColors.primary,
                    color: 'var(--brand-primary)',
                    cursor: 'pointer',
                    border: `2px solid ${bgColors.border}`,
                    boxShadow: '0 4px 15px rgba(0,0,0,0.08)',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    overflow: 'hidden',
                    fontWeight: '800',
                    fontSize: '15px',
                  }}
                >
                  {!userAvatar || avatarError ? (
                    userInitial
                  ) : (
                    <img
                      src={userAvatar}
                      alt="Profile"
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarError(true)}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  )}
                </div>
              ) : (
                <button onClick={() => navigate('/login')} style={{ padding: '0 20px', height: '42px', backgroundColor: 'var(--brand-primary)', color: 'white', border: 'none', borderRadius: '12px', fontWeight: '700', fontSize: '13.5px', cursor: 'pointer' }}>Sign In</button>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 24px 0 36px', width: '100%', boxSizing: 'border-box' }}>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center', maxWidth: 'calc(100% - 130px)', pointerEvents: 'auto' }}>
              {showLeftScroll && (
                <button
                  type="button"
                  aria-label="Scroll categories left"
                  onClick={() => categoryScrollRef.current?.scrollBy({ left: -680, behavior: 'smooth' })}
                  style={{ position: 'absolute', left: '-16px', zIndex: 5, background: bgColors.primary, border: `1px solid ${bgColors.border}`, width: '32px', height: '32px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 12px rgba(0,0,0,0.12)' }}
                >
                  <MdChevronLeft size={22} color={bgColors.textMain} />
                </button>
              )}
              
              <div
                ref={categoryScrollRef}
                onScroll={checkScrollArrows}
                onMouseDown={handleMouseDown}
                onMouseLeave={handleMouseUp}
                onMouseUp={handleMouseUp}
                onMouseMove={handleMouseMove}
                className="custom-scrollbar"
                style={{ display: 'flex', gap: '8px', overflowX: 'auto', scrollbarWidth: 'none', padding: '4px 0', WebkitOverflowScrolling: 'touch', cursor: 'grab', width: '100%' }}
              >
                {categories.map(cat => (
                  <button key={cat} onClick={() => setActiveCategory(cat)} style={{ flexShrink: 0, padding: '8px 18px', borderRadius: '24px', border: activeCategory === cat ? '1px solid transparent' : `1px solid ${bgColors.border}`, backgroundColor: activeCategory === cat ? 'var(--brand-primary)' : bgColors.primary, color: activeCategory === cat ? 'white' : bgColors.textMuted, fontWeight: '700', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {getCategoryIcon(cat)} {cat}
                  </button>
                ))}
              </div>

              {showRightScroll && (
                <button
                  type="button"
                  aria-label="Scroll categories right"
                  onClick={() => categoryScrollRef.current?.scrollBy({ left: 680, behavior: 'smooth' })}
                  style={{ position: 'absolute', right: '-16px', zIndex: 5, background: bgColors.primary, border: `1px solid ${bgColors.border}`, width: '32px', height: '32px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 12px rgba(0,0,0,0.12)' }}
                >
                  <MdChevronRight size={22} color={bgColors.textMain} />
                </button>
              )}
            </div>

            <button onClick={() => setIsFilterOpen(true)} style={{ pointerEvents: 'auto', padding: '8px 18px', borderRadius: '24px', border: `1px solid ${bgColors.border}`, backgroundColor: bgColors.primary, color: bgColors.textMuted, fontWeight: '700', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', boxShadow: '0 2px 6px rgba(0,0,0,0.05)' }}>
              <MdTune size={18} /> Filters
            </button>
          </div>
        </div>

        {/* ========================================================= */}
        {/* 💻 DESKTOP UI: LOCATE ME BUTTON (FIXED PLACEMENT)         */}
        {/* ========================================================= */}
        <div className="desktop-ui" style={{ position: 'absolute', bottom: '30px', right: '30px', zIndex: 900000, pointerEvents: 'auto' }}>
          <button onClick={handleLocateUser} style={{ width: '48px', height: '48px', backgroundColor: bgColors.primary, border: `1px solid ${bgColors.border}`, borderRadius: '50%', display: 'flex', justifyContent: 'center', alignItems: 'center', boxShadow: '0 8px 25px rgba(0,0,0,0.15)', cursor: 'pointer' }}>
            {isLocating ? <div style={{ width: '20px', height: '20px', border: `3px solid ${bgColors.border}`, borderTopColor: 'var(--brand-primary)', borderRadius: '50%', animation: 'spin 1s linear infinite' }} /> : <MdOutlineNearMe size={24} color="var(--brand-primary)" style={{ transform: 'translate(-1px, 1px)' }} />}
          </button>
        </div>

        {/* ========================================================= */}
        {/* 📱 MOBILE UI (Strictly hidden on Desktop)                 */}
        {/* ========================================================= */}
        <div className="mobile-ui-block" style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 900000, pointerEvents: 'none' }}>
          
          <div style={{ background: 'var(--brand-gradient)', padding: '16px 16px 20px 16px', pointerEvents: 'auto', boxShadow: '0 4px 15px rgba(0,0,0,0.15)' }}>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <MdLocationOn size={24} color="#FFFFFF" />
                <span style={{ fontSize: '20px', fontWeight: '900', color: '#FFFFFF', letterSpacing: '-0.5px' }}>LocalLook</span>
              </div>
              
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <button
                  type="button"
                  onClick={toggleDarkMode}
                  aria-label="Toggle color theme"
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '50%',
                    backgroundColor: 'rgba(255, 255, 255, 0.2)',
                    border: '1px solid rgba(255, 255, 255, 0.35)',
                    color: '#FFFFFF',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    cursor: 'pointer',
                    flexShrink: 0
                  }}
                >
                  {isDarkMode ? <MdLightMode size={19} /> : <MdDarkMode size={19} />}
                </button>

                <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
                  <NotificationBell session={session} isSidebarMode={false} />
                </div>
                
                <div
                  onClick={() => session ? navigate('/profile') : navigate('/login')}
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '50%',
                    backgroundColor: '#FFFFFF',
                    color: 'var(--brand-primary)',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    cursor: 'pointer',
                    flexShrink: 0,
                    border: '2px solid #FFFFFF',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                    overflow: 'hidden',
                    fontWeight: '800',
                    fontSize: '14px',
                  }}
                >
                  {!session ? (
                    <MdPersonOutline size={22} color="var(--brand-primary)" />
                  ) : !userAvatar || avatarError ? (
                    userInitial
                  ) : (
                    <img
                      src={userAvatar}
                      alt="Profile"
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarError(true)}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  )}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', position: 'relative' }}>
              
              <div style={{ display: 'flex', alignItems: 'center', backgroundColor: bgColors.primary, border: `1px solid ${bgColors.border}`, borderRadius: '20px', padding: '0 14px', height: '42px', flexGrow: 1, minWidth: 0, boxShadow: '0 4px 10px rgba(0,0,0,0.1)' }}>
                <MdSearch size={20} color={bgColors.textMuted} style={{ flexShrink: 0 }} />
                <input
                  type="text"
                  placeholder="Search places, stores..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onFocus={() => setIsSearchFocused(true)}
                  style={{ border: 'none', background: 'transparent', flexGrow: 1, minWidth: 0, outline: 'none', color: bgColors.textMain, fontSize: '16px', marginLeft: '8px', fontWeight: '500', height: '100%', width: '100%' }}
                />
                {searchTerm && (
                  <button type="button" onClick={() => setSearchTerm('')} aria-label="Clear search" style={{ background: 'none', border: 'none', color: bgColors.textMuted, cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '2px', flexShrink: 0 }}>
                    <MdClose size={18} />
                  </button>
                )}
              </div>
              
              <button onClick={() => setIsFilterOpen(true)} style={{ width: '42px', height: '42px', backgroundColor: bgColors.primary, border: `1px solid ${bgColors.border}`, borderRadius: '12px', display: 'flex', justifyContent: 'center', alignItems: 'center', cursor: 'pointer', boxShadow: '0 4px 10px rgba(0,0,0,0.1)', color: 'var(--brand-primary)', flexShrink: 0, position: 'relative' }}>
                <MdTune size={20} />
                {(activeCategory !== 'All' || filters.openNow || filters.distance !== 10 || filters.minRating > 0) && (
                  <span style={{ position: 'absolute', top: '8px', right: '8px', width: '10px', height: '10px', backgroundColor: 'var(--danger)', borderRadius: '50%', border: `2px solid ${bgColors.primary}` }} />
                )}
              </button>

              {isSearchFocused && searchTerm.trim().length > 0 && (
                 <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 999998, marginTop: '12px' }}>
                    <div onClick={() => setIsSearchFocused(false)} style={{ position: 'fixed', inset: 0, zIndex: -1 }} />
                    <div
                      className="custom-scrollbar"
                      onMouseDown={(e) => e.stopPropagation()}
                      style={{ backgroundColor: bgColors.primary, border: `1px solid ${bgColors.border}`, borderRadius: '16px', boxShadow: '0 15px 35px rgba(0,0,0,0.2)', overflowY: 'auto', maxHeight: '50vh', padding: '8px 0' }}
                    >
                      {isSearching && searchResults.stores.length === 0 && searchResults.items.length === 0 ? (
                        <div style={{ padding: '16px', textAlign: 'center', color: bgColors.textMuted, fontSize: '13px', fontWeight: '600' }}>
                          Searching...
                        </div>
                      ) : searchResults.stores.length === 0 && searchResults.items.length === 0 ? (
                        <div style={{ padding: '16px', textAlign: 'center', color: bgColors.textMuted, fontSize: '13px' }}>
                          No results found for "{searchTerm}"
                        </div>
                      ) : (
                        <>
                          {searchResults.stores.map(store => {
                            const storeThumb = store.logo_url || store.cover_image_url;
                            return (
                              <div key={store.id} onClick={() => handleSearchResultClick(store, 'store')} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 16px', borderBottom: `1px solid ${bgColors.secondary}`, cursor: 'pointer' }}>
                                {storeThumb ? (
                                  <img
                                    src={storeThumb}
                                    alt={store.store_name}
                                    style={{ width: '38px', height: '38px', borderRadius: '50%', objectFit: 'cover', border: `1px solid ${bgColors.border}`, flexShrink: 0 }}
                                  />
                                ) : (
                                  <div style={{ width: '38px', height: '38px', borderRadius: '50%', backgroundColor: isDarkMode ? 'rgba(59, 130, 246, 0.16)' : '#EFF6FF', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                    <MdStorefront size={19} color="var(--brand-primary)" />
                                  </div>
                                )}
                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <div style={{ fontSize: '14px', fontWeight: '800', color: bgColors.textMain, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{store.store_name}</div>
                                  <div style={{ fontSize: '11.5px', color: bgColors.textMuted }}>{store.industry || store.store_category}</div>
                                </div>
                              </div>
                            );
                          })}
                          {searchResults.items.map(item => (
                            <div key={item.id} onClick={() => handleSearchResultClick(item, 'item')} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '12px 16px', borderBottom: `1px solid ${bgColors.secondary}`, cursor: 'pointer' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
                                {item.image_url ? (
                                  <img
                                    src={item.image_url}
                                    alt={item.item_name}
                                    style={{ width: '38px', height: '38px', borderRadius: '10px', objectFit: 'cover', border: `1px solid ${bgColors.border}`, flexShrink: 0 }}
                                  />
                                ) : (
                                  <div style={{ width: '38px', height: '38px', borderRadius: '10px', backgroundColor: isDarkMode ? 'rgba(59, 130, 246, 0.16)' : '#EFF6FF', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                    <MdFastfood size={18} color="var(--brand-primary)" />
                                  </div>
                                )}
                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <div style={{ fontSize: '13.5px', fontWeight: '800', color: bgColors.textMain, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.item_name}</div>
                                  {item.stores?.store_name && <div style={{ fontSize: '11.5px', color: bgColors.textMuted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Available at {item.stores.store_name}</div>}
                                </div>
                              </div>
                              <span style={{ fontSize: '13px', fontWeight: '800', color: isDarkMode ? '#60A5FA' : 'var(--brand-primary)', backgroundColor: isDarkMode ? 'rgba(59, 130, 246, 0.15)' : '#EFF6FF', padding: '4px 10px', borderRadius: '8px', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
                                ₱{Number(item.price).toFixed(2)}
                              </span>
                            </div>
                          ))}
                        </>
                      )}
                    </div>
                 </div>
              )}
            </div>
          </div>

          <div style={{ padding: '12px 16px', display: 'flex', justifyContent: 'flex-end', pointerEvents: 'none' }}>
            <button onClick={() => setIsLocationModalOpen(true)} style={{ pointerEvents: 'auto', display: 'flex', alignItems: 'center', gap: '6px', background: bgColors.primary, border: `1px solid ${bgColors.border}`, padding: '10px 16px', borderRadius: '24px', color: bgColors.textMain, fontSize: '14px', fontWeight: '800', cursor: 'pointer', boxShadow: '0 4px 15px rgba(0,0,0,0.12)' }}>
              <MdLocationOn size={18} color="var(--brand-primary)" /> {activeLocation.name} <MdExpandMore size={18} color={bgColors.textMuted} />
            </button>
          </div>
        </div>

        {/* 📱 Mobile Floating Action Buttons (Locate Me Only) */}
        <div className="mobile-ui-flex" style={{ position: 'absolute', bottom: '24px', right: '16px', zIndex: 900000, pointerEvents: 'none', flexDirection: 'column', gap: '8px' }}>
           <button onClick={handleLocateUser} style={{ pointerEvents: 'auto', width: '48px', height: '48px', backgroundColor: bgColors.primary, border: `1px solid ${bgColors.border}`, borderRadius: '50%', boxShadow: '0 4px 15px rgba(0,0,0,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {isLocating ? <div style={{ width: '20px', height: '20px', border: `3px solid ${bgColors.border}`, borderTopColor: 'var(--brand-primary)', borderRadius: '50%', animation: 'spin 1s linear infinite' }} /> : <MdOutlineNearMe size={24} color="var(--brand-primary)" style={{ transform: 'translate(-1px, 1px)' }} />}
           </button>
        </div>

        {(!isMapLoaded || !isDataLoaded) && (
          <div style={{ position: 'absolute', inset: 0, backgroundColor: isDarkMode ? 'rgba(15, 23, 42, 0.7)' : 'rgba(255, 255, 255, 0.5)', backdropFilter: 'blur(10px)', zIndex: 20, display: 'flex', justifyContent: 'center', alignItems: 'center', flexDirection: 'column', transition: 'opacity 0.5s ease' }}>
            <div style={{ width: '48px', height: '48px', border: `4px solid ${bgColors.border}`, borderTopColor: 'var(--brand-primary)', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
            <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
            <strong style={{ marginTop: '16px', color: bgColors.textMain, fontSize: '15px' }}>Loading Map...</strong>
          </div>
        )}

      </div>
    </>
  );
};