import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { CATEGORY_COLORS } from '../components/MapMarkers';
import {
  MdSearch,
  MdTune,
  MdExpandMore,
  MdLocationOn,
  MdStore,
  MdStorefront,
  MdClose,
  MdStar,
  MdChevronLeft,
  MdChevronRight,
  MdArrowBack,
  MdCheckCircle,
  MdLocalOffer,
  MdRestaurantMenu,
  MdGridView,
  MdRestaurant,
  MdShoppingCart,
  MdFaceRetouchingNatural,
  MdLocalHospital,
  MdDirectionsCar,
  MdHotel,
  MdHomeRepairService,
  MdAccountBalance
} from 'react-icons/md';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://locallook-api.onrender.com';

const calculateDistance = (lat1, lon1, lat2, lon2) => {
  const l1 = Number(lat1); const ln1 = Number(lon1);
  const l2 = Number(lat2); const ln2 = Number(lon2);
  if (isNaN(l1) || isNaN(ln1) || isNaN(l2) || isNaN(ln2)) return Infinity;
  const R = 6371; 
  const dLat = (l2 - l1) * Math.PI / 180; const dLon = (ln2 - ln1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) + Math.cos(l1 * Math.PI / 180) * Math.cos(l2 * Math.PI / 180) * Math.sin(dLon/2) * Math.sin(dLon/2);
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)));
};

const formatDistance = (km) => {
  if (km === Infinity || isNaN(km)) return "-- km";
  if (km < 0.1) return "Near you";
  return `${km.toFixed(1)} km`;
};

const DEFAULT_LOCATION = { lat: 12.3985, lng: 121.9823 };

const CATEGORIES = [
  { name: 'All', icon: <MdGridView size={18} /> },
  { name: 'Food & Dining', icon: <MdRestaurant size={18} /> },
  { name: 'Grocery & Retail', icon: <MdShoppingCart size={18} /> },
  { name: 'Beauty & Personal Care', icon: <MdFaceRetouchingNatural size={18} /> },
  { name: 'Health & Medical', icon: <MdLocalHospital size={18} /> },
  { name: 'Automotive', icon: <MdDirectionsCar size={18} /> },
  { name: 'Travel & Accommodation', icon: <MdHotel size={18} /> },
  { name: 'Home & Professional Services', icon: <MdHomeRepairService size={18} /> },
  { name: 'Financial & Business', icon: <MdAccountBalance size={18} /> }
];

export default function ExplorePage() {
  const navigate = useNavigate();
  const [stores, setStores] = useState([]);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  
  const [viewMode, setViewMode] = useState('places'); 
  const [focusedSwimlane, setFocusedSwimlane] = useState(null); 
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selectedOptions, setSelectedOptions] = useState({});
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [userLocation, setUserLocation] = useState(DEFAULT_LOCATION);
  const [locationError, setLocationError] = useState(false);

  // Search & Filter State
  const [searchTerm, setSearchTerm] = useState('');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);
  const [filters, setFilters] = useState({ category: 'All', distance: 10, minRating: 0, openNow: false });

  // Drag Scroll Refs & State
  const swimlaneRefs = useRef({});
  const dragState = useRef({ isDown: false, startX: 0, scrollLeft: 0, activeRef: null });
  const [scrollState, setScrollState] = useState({
    categories: { left: false, right: true },
    near: { left: false, right: true },
    top: { left: false, right: true },
    new: { left: false, right: true }
  });

  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => { setUserLocation({ lat: position.coords.latitude, lng: position.coords.longitude }); setLocationError(false); },
        () => setLocationError(true), { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
      );
    } else { setLocationError(true); }

    const fetchData = async () => {
      setLoading(true);
      try {
        const [storesRes, reviewsRes, itemsRes] = await Promise.all([
          fetch(`${API_BASE_URL}/api/stores`),
          supabase.from('reviews').select('store_id, rating'),
          supabase.from('items').select('*, stores(store_name, is_open, store_category, logo_url)')
        ]);

        if (!storesRes.ok) throw new Error('Failed to fetch stores');
        const storesData = await storesRes.json();
        const reviewsData = reviewsRes.data || [];
        const itemsData = itemsRes.data || [];

        const processedStores = (Array.isArray(storesData) ? storesData : []).map(store => {
          const storeReviews = reviewsData.filter(r => r.store_id === store.id);
          const ratings = storeReviews.map(r => r.rating);
          const avgRating = ratings.length > 0 ? (ratings.reduce((a, b) => a + b, 0) / ratings.length) : 0;
          return { ...store, avgRating, reviewCount: ratings.length };
        });

        setStores(processedStores);
        setItems(itemsData);

        // Initial scroll check
        setTimeout(() => {
          ['categories', 'near', 'top', 'new'].forEach(checkScrollVisibility);
        }, 100);

      } catch (error) {
        console.error('Error fetching explore data:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  useEffect(() => {
    const subscription = supabase.channel('public:stores_explore')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'stores' }, (payload) => {
          setStores(currentStores => currentStores.map(store => store.id === payload.new.id ? { ...store, is_open: payload.new.is_open } : store));
      }).subscribe();
    return () => { supabase.removeChannel(subscription); };
  }, []);

  // --- SCROLL & DRAG LOGIC ---
  const checkScrollVisibility = (key) => {
    const el = swimlaneRefs.current[key];
    if (!el) return;
    setScrollState(prev => ({
      ...prev,
      [key]: {
        left: el.scrollLeft > 0,
        right: Math.ceil(el.scrollLeft + el.clientWidth) < el.scrollWidth
      }
    }));
  };

  const handleDragStart = (e, refKey) => {
    const ref = swimlaneRefs.current[refKey];
    if (!ref) return;
    dragState.current = { isDown: true, startX: e.pageX - ref.offsetLeft, scrollLeft: ref.scrollLeft, activeRef: ref, refKey };
    ref.style.cursor = 'grabbing';
  };
  const handleDragEnd = () => {
    const ref = dragState.current.activeRef;
    if (ref) {
      ref.style.cursor = 'grab';
      checkScrollVisibility(dragState.current.refKey);
    }
    dragState.current.isDown = false;
    dragState.current.activeRef = null;
  };
  const handleDragMove = (e) => {
    if (!dragState.current.isDown || !dragState.current.activeRef) return;
    e.preventDefault();
    const ref = dragState.current.activeRef;
    const x = e.pageX - ref.offsetLeft;
    const walk = (x - dragState.current.startX) * 2;
    ref.scrollLeft = dragState.current.scrollLeft - walk;
    checkScrollVisibility(dragState.current.refKey);
  };
  
  const scrollSwimlane = (refKey, direction) => {
    const ref = swimlaneRefs.current[refKey];
    if (ref) {
      const distance = refKey === 'categories' ? 680 : 520;
      const scrollAmount = direction === 'left' ? -distance : distance;
      ref.scrollBy({ left: scrollAmount, behavior: 'smooth' });
      setTimeout(() => checkScrollVisibility(refKey), 350);
    }
  };

  // --- FILTERING LOGIC ---
  const processedStoreList = stores.map(store => ({ ...store, distance: calculateDistance(userLocation.lat, userLocation.lng, store.lat, store.lng) }));

  const filteredStores = processedStoreList.filter(store => {
    if (filters.category !== 'All' && store.store_category !== filters.category) return false;
    if (filters.openNow && !store.is_open) return false;
    if (store.distance > filters.distance) return false;
    if (filters.minRating > 0 && store.avgRating < filters.minRating) return false;
    
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      if (!store.store_name?.toLowerCase().includes(term) && !store.store_category?.toLowerCase().includes(term) && !store.industry?.toLowerCase().includes(term)) return false;
    }
    return true;
  });

  const filteredItems = items.filter(item => {
    if (filters.category !== 'All' && item.stores?.store_category !== filters.category) return false;
    if (filters.openNow && !item.stores?.is_open) return false;
    
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      if (!item.item_name?.toLowerCase().includes(term) && !item.stores?.store_name?.toLowerCase().includes(term)) return false;
    }
    return true;
  });

  const allTopRatedStores = [...filteredStores].sort((a, b) => b.avgRating - a.avgRating);
  const allNearYouStores = [...filteredStores].sort((a, b) => a.distance - b.distance);
  const allNewlyAddedStores = [...filteredStores].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  // --- RENDERERS ---
  const renderDesktopStoreCard = (store, index, isSwimlane = false) => {
    const fallbackColor = CATEGORY_COLORS[store.store_category] || '#1E293B';
    return (
      <div 
        key={`desktop-${store.id}-${index}`}
        className="explore-card"
        onClick={() => navigate(`/store/${store.id}`)}
        style={{
          minWidth: isSwimlane ? 'calc((100% - 40px) / 3)' : '100%',
          width: isSwimlane ? 'calc((100% - 40px) / 3)' : '100%',
          backgroundColor: 'var(--surface-color)',
          borderRadius: '16px',
          overflow: 'hidden',
          border: '1px solid var(--border-color)',
          cursor: 'pointer',
          boxShadow: '0 4px 10px rgba(0,0,0,0.03)',
          flexShrink: 0,
          scrollSnapAlign: 'start',
          userSelect: 'none'
        }}
      >
        <div style={{ height: '140px', background: store.cover_image_url ? `url(${store.cover_image_url}) center/cover no-repeat` : `linear-gradient(135deg, ${fallbackColor} 0%, ${fallbackColor}CC 100%)`, position: 'relative', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0) 100%)' }} />
          {!store.cover_image_url && <MdStore size={52} color="rgba(255,255,255,0.45)" style={{ position: 'relative', zIndex: 1 }} />}
          <div className="explore-card-vignette" />
          
          <div style={{ 
            position: 'absolute', top: '12px', right: '12px', 
            backgroundColor: 'rgba(15, 23, 42, 0.35)', 
            backdropFilter: 'blur(12px) saturate(160%)', WebkitBackdropFilter: 'blur(12px) saturate(160%)',
            border: '1px solid rgba(255, 255, 255, 0.28)',
            color: store.is_open ? '#FFFFFF' : '#F1F5F9', 
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.35)',
            padding: '4px 10px', borderRadius: '8px', fontSize: '11px', fontWeight: '900', letterSpacing: '0.5px',
            display: 'flex', alignItems: 'center', gap: '6px', zIndex: 2 
          }}>
            {store.is_open && (
              <span style={{ position: 'relative', display: 'flex', width: '6px', height: '6px' }}>
                <span style={{ position: 'absolute', display: 'inline-flex', height: '100%', width: '100%', borderRadius: '50%', backgroundColor: '#34D399', opacity: 0.8, animation: 'ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite' }} />
                <span style={{ position: 'relative', display: 'inline-flex', borderRadius: '50%', width: '6px', height: '6px', backgroundColor: '#34D399', boxShadow: '0 0 6px rgba(52, 211, 153, 0.9)' }} />
              </span>
            )}
            {store.is_open ? 'OPEN' : 'CLOSED'}
          </div>
        </div>

        <div style={{ padding: '16px' }}>
          <h3 style={{ margin: '0 0 4px 0', fontSize: '17px', fontWeight: '900', color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{store.store_name}</h3>
          <p style={{ margin: '0 0 12px 0', fontSize: '13px', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{store.industry || store.store_category}</p>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#D97706', fontSize: '13px', fontWeight: '800' }}><MdStar size={16} /> {store.reviewCount > 0 ? store.avgRating.toFixed(1) : 'New'}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--text-muted)', fontSize: '12px', fontWeight: '700' }}><MdLocationOn size={14} /> {formatDistance(store.distance)}</div>
          </div>
        </div>
      </div>
    );
  };

  const renderMobileStoreCard = (store, index) => {
    const fallbackColor = CATEGORY_COLORS[store.store_category] || '#1E293B';
    
    return (
      <div 
        key={`mobile-${store.id}-${index}`} 
        onClick={() => navigate(`/store/${store.id}`)} 
        style={{ 
          width: '100%', display: 'flex', gap: '14px', padding: '12px', marginBottom: '12px', 
          border: '1px solid var(--border-color)', borderRadius: '16px', 
          backgroundColor: 'var(--surface-color)', cursor: 'pointer', 
          boxShadow: '0 2px 10px rgba(0,0,0,0.02)', flexShrink: 0
        }}
      >
        <div style={{ position: 'relative', width: '100px', height: '75px', borderRadius: '10px', background: store.cover_image_url ? `url(${store.cover_image_url}) center/cover no-repeat` : `linear-gradient(135deg, ${fallbackColor} 0%, ${fallbackColor}CC 100%)`, flexShrink: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', border: '1px solid var(--border-color)', overflow: 'hidden' }}>
          {!store.cover_image_url && <MdStore size={32} color="rgba(255,255,255,0.45)" />}
          
          <div style={{ 
            position: 'absolute', top: '6px', right: '6px', 
            padding: '2px 6px', borderRadius: '6px', fontSize: '9px', fontWeight: '900', letterSpacing: '0.4px',
            backgroundColor: 'rgba(15, 23, 42, 0.72)',
            border: '1px solid rgba(255, 255, 255, 0.15)',
            color: store.is_open ? '#FFFFFF' : '#CBD5E1', backdropFilter: 'blur(6px)',
            display: 'flex', alignItems: 'center', gap: '4px'
          }}>
            {store.is_open && <span style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: '#10B981' }} />}
            {store.is_open ? 'OPEN' : 'CLOSED'}
          </div>
        </div>
        
        <div style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', overflow: 'hidden' }}>
          <h3 style={{ margin: '0 0 4px 0', fontSize: '15px', fontWeight: '900', color: 'var(--text-main)', display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{store.store_name}</h3>
          <p style={{ margin: '0 0 8px 0', fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{store.industry || store.store_category}</p>
          
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#D97706', fontSize: '13px', fontWeight: '800' }}>
              <MdStar size={16} /> {store.reviewCount > 0 ? store.avgRating.toFixed(1) : 'New'}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--text-muted)', fontSize: '12px', fontWeight: '700' }}>
              <MdLocationOn size={14} /> {formatDistance(store.distance)}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderItemCard = (item) => (
    <div
      key={`desktop-item-${item.id}`}
      className="explore-card"
      onClick={() => {
        let parsedOptions = [];
        try {
          parsedOptions = typeof item.options === 'string' ? JSON.parse(item.options) : item.options;
        } catch (e) {}
        const optionGroups = Array.isArray(parsedOptions) ? parsedOptions : [];

        const initialSelections = {};
        optionGroups.forEach(group => {
          if (group.choices && group.choices.length > 0) {
            initialSelections[group.name] = group.choices[0];
          }
        });

        setSelectedProduct({ ...item, parsedOptions: optionGroups });
        setSelectedOptions(initialSelections);
      }}
      style={{
        width: '100%',
        display: 'flex',
        padding: '16px',
        backgroundColor: 'var(--surface-color)',
        gap: '16px',
        alignItems: 'center',
        cursor: 'pointer',
        borderRadius: '16px',
        border: '1px solid var(--border-color)',
        boxShadow: '0 4px 10px rgba(0,0,0,0.02)',
        overflow: 'hidden'
      }}
    >
      <div className="explore-card-vignette" />
      {item.image_url ? (
        <img src={item.image_url} alt={item.item_name} style={{ width: '80px', height: '80px', objectFit: 'cover', borderRadius: '12px', flexShrink: 0, border: '1px solid var(--border-color)' }} />
      ) : (
        <div style={{ width: '80px', height: '80px', backgroundColor: 'var(--surface-hover)', borderRadius: '12px', display: 'flex', justifyContent: 'center', alignItems: 'center', flexShrink: 0, border: '1px solid var(--border-color)' }}><MdRestaurantMenu size={28} color="var(--icon-color)" /></div>
      )}
      <div style={{ flexGrow: 1, minWidth: 0 }}>
        <h4 style={{ margin: '0 0 6px 0', fontSize: '16px', color: 'var(--text-main)', fontWeight: '800', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{item.item_name}</h4>
        <div style={{ fontSize: '15px', fontWeight: '900', color: 'var(--brand-primary)', marginBottom: '6px' }}>₱{parseFloat(item.price).toFixed(0)}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px', color: 'var(--text-muted)', fontWeight: '600' }}>
          <MdStorefront size={14} style={{ flexShrink: 0 }} /> <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.stores?.store_name || 'Unknown'}</span>
        </div>
      </div>
    </div>
  );

  const StoreSkeleton = () => (
    <div style={{ minWidth: '260px', width: '260px', height: '220px', backgroundColor: 'var(--surface-color)', borderRadius: '16px', border: '1px solid var(--border-color)', overflow: 'hidden', flexShrink: 0 }}>
      <div style={{ height: '120px', backgroundColor: 'var(--surface-hover)', animation: 'pulse 1.5s infinite' }} />
      <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ height: '16px', width: '70%', backgroundColor: 'var(--border-color)', borderRadius: '6px', animation: 'pulse 1.5s infinite' }} />
        <div style={{ height: '14px', width: '50%', backgroundColor: 'var(--surface-hover)', borderRadius: '6px', animation: 'pulse 1.5s infinite' }} />
      </div>
    </div>
  );

  return (
    <div style={{ height: '100%', overflowY: 'auto', backgroundColor: 'var(--bg-color)', paddingBottom: '40px', fontFamily: 'var(--font-main)', position: 'relative' }}>
      
      <style>{`
        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
        .custom-scrollbar::-webkit-scrollbar { display: none; }
        
        .desktop-ui { display: block; }
        .mobile-ui-block { display: none; }
        .explore-container { padding: 8px 20px 20px 20px; }
        
        .swimlane-wrapper { position: relative; }
        .swimlane-arrow { position: absolute; top: 50%; transform: translateY(-50%); z-index: 10; opacity: 0; transition: opacity 0.2s; background: var(--surface-color); border: 1px solid var(--border-color); border-radius: 50%; width: 44px; height: 44px; display: flex; justify-content: center; align-items: center; cursor: pointer; box-shadow: 0 8px 20px rgba(0,0,0,0.1); color: var(--text-main); }
        .swimlane-wrapper:hover .swimlane-arrow { opacity: 1; }
        .swimlane-arrow.left { left: 5px; }
        .swimlane-arrow.right { right: 5px; }

        .category-pills-wrapper { position: relative; display: flex; align-items: center; }
        .category-pill-arrow {
          position: absolute;
          top: 50%;
          transform: translateY(-50%);
          z-index: 10;
          width: 34px;
          height: 34px;
          border-radius: 50%;
          background: var(--surface-color);
          border: 1px solid var(--border-color);
          display: flex;
          justify-content: center;
          align-items: center;
          cursor: pointer;
          color: var(--text-main);
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
          transition: transform 0.15s, background-color 0.15s;
        }
        .category-pill-arrow:hover {
          background: var(--surface-hover);
          transform: translateY(-50%) scale(1.06);
        }
        .category-pill-arrow.left { left: 8px; }
        .category-pill-arrow.right { right: 8px; }

        .category-pills-track {
          margin-left: 16px;
          margin-right: 16px;
          padding: 4px 0;
        }
        @media (min-width: 769px) {
          .category-pills-track.has-left-arrow { margin-left: 25px; }
          .category-pills-track.has-right-arrow { margin-right: 25px; }
        }

        @keyframes ping { 75%, 100% { transform: scale(2); opacity: 0; } }

        .swimlane-container { display: flex; gap: 20px; overflow-x: auto; padding-bottom: 15px; padding-top: 5px; cursor: grab; }
        .grid-container { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }

        .explore-card { position: relative; }
        .explore-card-vignette {
          position: absolute;
          inset: 0;
          background: radial-gradient(circle, rgba(15, 23, 42, 0.1) 20%, rgba(15, 23, 42, 0.55) 100%);
          opacity: 0;
          transition: opacity 0.25s ease;
          pointer-events: none;
          z-index: 1;
        }
        .explore-card:hover .explore-card-vignette {
          opacity: 1;
        }

        .explore-sticky-header {
          padding: 14px 36px 0 36px;
        }
        .explore-header-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          margin-bottom: 10px;
        }
        .explore-header-controls {
          display: flex;
          align-items: center;
          gap: 12px;
          flex: 1;
          justify-content: flex-end;
          min-width: 0;
        }
        .explore-search-box {
          width: 100%;
          max-width: 300px;
        }

        @media (max-width: 768px) {
          .desktop-ui { display: none !important; }
          .mobile-ui-block { display: block !important; }
          .explore-container { padding: 0; }
          .grid-container { display: flex; flex-direction: column; gap: 0; }
          .explore-sticky-header {
            padding: 12px 16px 0 16px;
          }
          .explore-header-top {
            flex-direction: column;
            align-items: stretch;
            gap: 10px;
          }
          .explore-header-controls {
            justify-content: space-between;
          }
          .explore-search-box {
            max-width: 100%;
          }
        }
      `}</style>

      {/* 🚀 SHARED FILTERS MODAL */}
      {isFilterOpen && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.6)', backdropFilter: 'blur(4px)', zIndex: 999999, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <div style={{ backgroundColor: 'var(--surface-color)', padding: '24px', borderRadius: '24px', width: '90%', maxWidth: '380px', maxHeight: '85vh', overflowY: 'auto', boxShadow: '0 20px 40px rgba(0,0,0,0.1)' }}>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: '900', color: 'var(--text-main)' }}>Filters</h3>
              <button onClick={() => setIsFilterOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><MdClose size={22} /></button>
            </div>

            <div style={{ marginBottom: '24px' }}>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '8px' }}>Category</label>
              <div style={{ position: 'relative' }}>
                <button onClick={() => setIsCategoryDropdownOpen(!isCategoryDropdownOpen)} style={{ width: '100%', padding: '12px 16px', borderRadius: '12px', border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', fontSize: '14px', fontWeight: '700', color: 'var(--text-main)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ display: 'flex', alignItems: 'center', color: 'var(--brand-primary)' }}>
                      {CATEGORIES.find(c => c.name === filters.category)?.icon}
                    </span>
                    {filters.category}
                  </div>
                  <MdExpandMore size={20} color="var(--text-muted)" style={{ transform: isCategoryDropdownOpen ? 'rotate(180deg)' : 'none', transition: '0.2s' }} />
                </button>
                {isCategoryDropdownOpen && (
                  <div className="custom-scrollbar" style={{ position: 'absolute', top: '100%', left: 0, right: 0, marginTop: '8px', backgroundColor: 'var(--surface-color)', border: '1px solid var(--border-color)', borderRadius: '12px', boxShadow: '0 10px 25px rgba(0,0,0,0.1)', zIndex: 10, maxHeight: '200px', overflowY: 'auto' }}>
                    {CATEGORIES.map(cat => (
                      <div key={cat.name} onClick={() => { setFilters({...filters, category: cat.name}); setIsCategoryDropdownOpen(false); setFocusedSwimlane(null); }} style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', borderBottom: '1px solid var(--border-color)', backgroundColor: filters.category === cat.name ? 'var(--surface-hover)' : 'transparent', color: filters.category === cat.name ? 'var(--brand-primary)' : 'var(--text-main)', fontWeight: '700', fontSize: '13px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', color: filters.category === cat.name ? 'var(--brand-primary)' : 'var(--text-muted)' }}>
                          {cat.icon}
                        </div>
                        {cat.name}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div style={{ marginBottom: '24px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                <label style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-muted)' }}>Distance Radius</label>
                <span style={{ fontSize: '13px', fontWeight: '800', color: 'var(--brand-primary)' }}>{filters.distance} km</span>
              </div>
              <input type="range" min="1" max="50" value={filters.distance} onChange={(e) => setFilters({...filters, distance: Number(e.target.value)})} style={{ width: '100%', accentColor: 'var(--brand-primary)' }} />
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>{locationError ? 'Searching near Odiongan Plaza' : 'Searching near your current location'}</div>
              </div>

            <div style={{ marginBottom: '24px' }}>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: '700', color: 'var(--text-muted)', marginBottom: '8px' }}>Minimum Rating</label>
              <div style={{ display: 'flex', gap: '8px' }}>
                {[0, 3, 4, 5].map(rating => (
                  <button key={rating} onClick={() => setFilters({...filters, minRating: rating})} style={{ flex: 1, padding: '10px 0', borderRadius: '12px', border: filters.minRating === rating ? '2px solid var(--brand-primary)' : '1px solid var(--border-color)', backgroundColor: filters.minRating === rating ? 'var(--surface-hover)' : 'var(--bg-color)', color: filters.minRating === rating ? 'var(--brand-primary)' : 'var(--text-muted)', fontWeight: '800', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
                    {rating === 0 ? 'Any' : <>{rating}+ <MdStar size={16} /></>}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                onClick={() => {
                  setFilters({ category: 'All', distance: 10, minRating: 0, openNow: false });
                  setFocusedSwimlane(null);
                }}
                style={{ padding: '14px 18px', backgroundColor: 'var(--bg-color)', color: 'var(--text-main)', border: '1px solid var(--border-color)', borderRadius: '12px', fontWeight: '800', fontSize: '14px', cursor: 'pointer' }}
              >
                Reset
              </button>
              <button
                onClick={() => setIsFilterOpen(false)}
                style={{ flex: 1, padding: '14px', backgroundColor: 'var(--brand-primary)', color: 'white', border: 'none', borderRadius: '12px', fontWeight: '900', fontSize: '15px', cursor: 'pointer', boxShadow: '0 4px 12px rgba(37,99,235,0.2)' }}
              >
                Show {viewMode === 'places' ? filteredStores.length : filteredItems.length} Results
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🚀 PRODUCT DETAIL MODAL */}
      {selectedProduct && (() => {
        const optionGroups = selectedProduct.parsedOptions || [];
        let displayPrice = parseFloat(selectedProduct.price) || 0;
        let maxVariantPrice = 0;
        let hasVariantPrice = false;

        Object.values(selectedOptions).forEach(choice => {
          if (choice && choice.priceDiff && !isNaN(parseFloat(choice.priceDiff))) {
            const p = parseFloat(choice.priceDiff);
            if (p > 0) {
              hasVariantPrice = true;
              if (p > maxVariantPrice) maxVariantPrice = p;
            }
          }
        });
        if (hasVariantPrice) displayPrice = maxVariantPrice;

        const matchedStore = stores.find(s => s.id === selectedProduct.store_id);
        const storeLogo = selectedProduct.stores?.logo_url || matchedStore?.logo_url;

        return (
          <div
            onClick={() => setSelectedProduct(null)}
            style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(4px)', zIndex: 999999, display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '16px' }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="custom-scrollbar"
              style={{ backgroundColor: 'var(--surface-color)', borderRadius: '20px', width: '100%', maxWidth: '350px', maxHeight: '90vh', overflowY: 'auto', border: '1px solid var(--border-color)', boxShadow: '0 20px 40px rgba(0,0,0,0.22)' }}
            >
              {/* Compact Whole Square Product Image Header */}
              <div style={{ position: 'relative', width: '100%', padding: '16px 16px 12px 16px', backgroundColor: 'var(--surface-hover)', display: 'flex', justifyContent: 'center', alignItems: 'center', borderBottom: '1px solid var(--border-color)', boxSizing: 'border-box' }}>
                <button
                  onClick={() => setSelectedProduct(null)}
                  style={{ position: 'absolute', top: '10px', right: '10px', width: '30px', height: '30px', borderRadius: '50%', backgroundColor: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(8px)', border: '1px solid rgba(255,255,255,0.2)', color: 'white', display: 'flex', justifyContent: 'center', alignItems: 'center', cursor: 'pointer', zIndex: 2 }}
                >
                  <MdClose size={17} />
                </button>

                <div style={{ position: 'relative', width: '350px', height: '300px', borderRadius: '14px', overflow: 'hidden', backgroundColor: 'var(--surface-color)', border: '1px solid var(--border-color)', boxShadow: '0 6px 16px rgba(0,0,0,0.08)', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
                  {selectedProduct.image_url ? (
                    <img
                      src={selectedProduct.image_url}
                      alt={selectedProduct.item_name}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  ) : (
                    <MdRestaurantMenu size={44} color="var(--icon-color)" style={{ opacity: 0.45 }} />
                  )}

                  {selectedProduct.stores && (
                    <div style={{ position: 'absolute', bottom: '8px', left: '8px', padding: '3px 8px', borderRadius: '6px', fontSize: '9.5px', fontWeight: '900', backgroundColor: 'rgba(15, 23, 42, 0.78)', backdropFilter: 'blur(8px)', color: selectedProduct.stores.is_open ? '#34D399' : '#CBD5E1', border: '1px solid rgba(255,255,255,0.18)', zIndex: 2 }}>
                      {selectedProduct.stores.is_open ? '● OPEN NOW' : 'CLOSED'}
                    </div>
                  )}
                </div>
              </div>

              {/* Product Details Body */}
              <div style={{ padding: '14px 16px 16px 16px' }}>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '7px' }}>
                  {selectedProduct.stores?.store_category && (
                    <span style={{ fontSize: '10.5px', fontWeight: '800', color: 'var(--brand-primary)', backgroundColor: 'var(--surface-hover)', padding: '3px 8px', borderRadius: '6px' }}>
                      {selectedProduct.stores.store_category}
                    </span>
                  )}
                  {selectedProduct.item_category && (
                    <span style={{ fontSize: '10.5px', fontWeight: '700', color: 'var(--text-muted)', backgroundColor: 'var(--bg-color)', border: '1px solid var(--border-color)', padding: '3px 8px', borderRadius: '6px' }}>
                      {selectedProduct.item_category}
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', marginBottom: '6px' }}>
                  <h2 style={{ margin: 0, fontSize: '17px', fontWeight: '900', color: 'var(--text-main)', lineHeight: '1.25' }}>
                    {selectedProduct.item_name}
                  </h2>
                  <div style={{ fontSize: '17px', fontWeight: '900', color: 'var(--brand-primary)', flexShrink: 0 }}>
                    ₱{displayPrice.toFixed(0)}
                  </div>
                </div>

                {selectedProduct.description && (
                  <p style={{ margin: '0 0 12px 0', fontSize: '12.5px', color: 'var(--text-muted)', lineHeight: '1.45', overflowWrap: 'anywhere' }}>
                    {selectedProduct.description}
                  </p>
                )}

                {/* Variants & Prices (from item.options) */}
                {optionGroups.length > 0 && (
                  <div style={{ marginBottom: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {optionGroups.map((group, gIndex) => (
                      <div key={gIndex}>
                        <div style={{ fontSize: '10.5px', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.4px', marginBottom: '6px' }}>
                          {group.name}
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {(group.choices || []).map((choice, cIndex) => {
                            const isSelected = selectedOptions[group.name]?.name === choice.name;
                            const priceDiff = parseFloat(choice.priceDiff);

                            return (
                              <button
                                key={cIndex}
                                type="button"
                                onClick={() => setSelectedOptions(prev => ({ ...prev, [group.name]: choice }))}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '5px 10px',
                                  borderRadius: '8px',
                                  border: isSelected ? '1.5px solid var(--brand-primary)' : '1px solid var(--border-color)',
                                  backgroundColor: isSelected ? 'var(--surface-hover)' : 'var(--bg-color)',
                                  color: isSelected ? 'var(--brand-primary)' : 'var(--text-main)',
                                  fontSize: '11.5px',
                                  fontWeight: '700',
                                  cursor: 'pointer',
                                  transition: 'all 0.15s'
                                }}
                              >
                                <span>{choice.name}</span>
                                {priceDiff > 0 && (
                                  <span style={{ fontWeight: '900', color: isSelected ? 'var(--brand-primary)' : 'var(--text-muted)' }}>
                                    • ₱{priceDiff.toFixed(0)}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Store Info Row ("Available at" + Real Store Logo) */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 10px', backgroundColor: 'var(--bg-color)', borderRadius: '12px', border: '1px solid var(--border-color)', marginBottom: '12px' }}>
                  {storeLogo ? (
                    <img
                      src={storeLogo}
                      alt={selectedProduct.stores?.store_name || 'Store Logo'}
                      style={{ width: '32px', height: '32px', borderRadius: '8px', objectFit: 'cover', border: '1px solid var(--border-color)', flexShrink: 0 }}
                    />
                  ) : (
                    <div style={{ width: '32px', height: '32px', borderRadius: '8px', backgroundColor: 'var(--surface-color)', border: '1px solid var(--border-color)', display: 'flex', justifyContent: 'center', alignItems: 'center', color: 'var(--brand-primary)', flexShrink: 0 }}>
                      <MdStorefront size={16} />
                    </div>
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '10px', fontWeight: '700', color: 'var(--text-muted)' }}>Available at</div>
                    <div style={{ fontSize: '12.5px', fontWeight: '800', color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {selectedProduct.stores?.store_name || 'Local Store'}
                    </div>
                  </div>
                </div>

                {/* View in Store Action Button (Deep-links to the product section) */}
                <button
                  onClick={() => {
                    const target = selectedProduct;
                    const resolvedSection = (target.item_category || target.category || '').trim() || null;
                    setSelectedProduct(null);
                    navigate(`/store/${target.store_id}?item=${target.id}`, {
                      state: {
                        targetItemId: String(target.id),
                        highlightItemId: String(target.id),
                        targetTab: 'Offerings',
                        targetSection: resolvedSection
                      }
                    });
                  }}
                  style={{ width: '100%', padding: '10px 14px', backgroundColor: 'var(--brand-primary)', color: 'white', border: 'none', borderRadius: '12px', fontWeight: '900', fontSize: '13.5px', cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center', boxShadow: '0 4px 12px rgba(37,99,235,0.22)' }}
                >
                  View in Store
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 🚀 COMPACT STICKY HEADER WITH UNDERLINE TABS */}
      <div className="explore-sticky-header" style={{ position: 'sticky', top: 0, zIndex: 100, backgroundColor: 'var(--bg-color)', borderBottom: '1px solid var(--border-color)', boxShadow: '0 2px 10px rgba(0,0,0,0.02)' }}>
        
        {/* Top Row: Title + Compact Controls */}
        <div className="explore-header-top">
          <div style={{ flexShrink: 0 }}>
            <h1 style={{ margin: 0, fontSize: '21px', fontWeight: '900', color: 'var(--text-main)', letterSpacing: '-0.5px', lineHeight: '1.15' }}>Explore</h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11.5px', color: locationError ? '#D97706' : 'var(--text-muted)', marginTop: '2px', fontWeight: '600' }}>
              <MdLocationOn size={13} /> {locationError ? 'Using Odiongan Plaza' : 'Near you'}
            </div>
          </div>

          <div className="explore-header-controls">
            {/* Compact Search Input */}
            <div className="explore-search-box" style={{ display: 'flex', alignItems: 'center', backgroundColor: 'var(--surface-color)', borderRadius: '10px', padding: '0 12px', height: '38px', border: '1px solid var(--border-color)' }}>
              <MdSearch size={18} color="var(--text-muted)" style={{ flexShrink: 0 }} />
              <input
                type="text"
                placeholder={`Search ${viewMode}...`}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{ border: 'none', background: 'transparent', flexGrow: 1, outline: 'none', color: 'var(--text-main)', fontSize: '13.5px', marginLeft: '8px', fontWeight: '500', height: '100%', minWidth: 0 }}
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm('')}
                  style={{ background: 'none', border: 'none', padding: '2px', display: 'flex', alignItems: 'center', cursor: 'pointer', color: 'var(--text-muted)' }}
                >
                  <MdClose size={16} />
                </button>
              )}
            </div>

            {/* Open Now Toggle + Filter Button */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
              <div onClick={() => setFilters({ ...filters, openNow: !filters.openNow })} style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', userSelect: 'none' }}>
                <span style={{ fontSize: '12.5px', fontWeight: '700', color: filters.openNow ? '#10B981' : 'var(--text-muted)', transition: 'color 0.3s' }}>Open Now</span>
                <div style={{ width: '34px', height: '18px', backgroundColor: filters.openNow ? '#10B981' : 'var(--border-color)', borderRadius: '12px', position: 'relative', transition: 'background-color 0.3s' }}>
                  <div style={{ width: '14px', height: '14px', backgroundColor: 'white', borderRadius: '50%', position: 'absolute', top: '2px', left: filters.openNow ? '18px' : '2px', transition: 'left 0.3s cubic-bezier(0.4, 0.0, 0.2, 1)', boxShadow: '0 2px 4px rgba(0,0,0,0.2)' }} />
                </div>
              </div>

              <button onClick={() => setIsFilterOpen(true)} style={{ position: 'relative', width: '38px', height: '38px', backgroundColor: 'var(--surface-color)', border: '1px solid var(--border-color)', borderRadius: '10px', display: 'flex', justifyContent: 'center', alignItems: 'center', cursor: 'pointer', color: 'var(--text-main)', flexShrink: 0 }}>
                <MdTune size={18} />
                {(filters.category !== 'All' || filters.distance !== 10 || filters.minRating > 0) && (
                  <span style={{ position: 'absolute', top: '7px', right: '7px', width: '7px', height: '7px', backgroundColor: '#EF4444', borderRadius: '50%', border: '2px solid var(--surface-color)' }} />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Row: Underline Tabs */}
        <div style={{ display: 'flex', gap: '24px' }}>
          <button
            onClick={() => { setViewMode('places'); setFocusedSwimlane(null); }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '7px',
              padding: '10px 0',
              background: 'none',
              border: 'none',
              borderBottom: viewMode === 'places' ? '3px solid var(--brand-primary)' : '3px solid transparent',
              color: viewMode === 'places' ? 'var(--brand-primary)' : 'var(--text-muted)',
              fontWeight: '800',
              fontSize: '14px',
              cursor: 'pointer',
              transition: 'color 0.2s, border-color 0.2s',
              marginBottom: '-1px'
            }}
          >
            <MdStorefront size={17} /> Places
          </button>
          <button
            onClick={() => { setViewMode('products'); setFocusedSwimlane(null); }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '7px',
              padding: '10px 0',
              background: 'none',
              border: 'none',
              borderBottom: viewMode === 'products' ? '3px solid var(--brand-primary)' : '3px solid transparent',
              color: viewMode === 'products' ? 'var(--brand-primary)' : 'var(--text-muted)',
              fontWeight: '800',
              fontSize: '14px',
              cursor: 'pointer',
              transition: 'color 0.2s, border-color 0.2s',
              marginBottom: '-1px'
            }}
          >
            <MdLocalOffer size={17} /> Products
          </button>
        </div>

      </div>

      {/* DYNAMIC CONTENT AREA */}
      <div className="explore-container">
        
        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '40px', padding: '20px' }}>
             <div><div style={{ height: '24px', width: '150px', backgroundColor: 'var(--border-color)', borderRadius: '6px', marginBottom: '16px', animation: 'pulse 1.5s infinite' }} /><div style={{ display: 'flex', gap: '16px', overflow: 'hidden' }}>{[1, 2, 3].map(n => <StoreSkeleton key={`s1-${n}`} />)}</div></div>
             <div><div style={{ height: '24px', width: '180px', backgroundColor: 'var(--border-color)', borderRadius: '6px', marginBottom: '16px', animation: 'pulse 1.5s infinite' }} /><div style={{ display: 'flex', gap: '16px', overflow: 'hidden' }}>{[1, 2, 3].map(n => <StoreSkeleton key={`s2-${n}`} />)}</div></div>
          </div>
        ) : (
          <>
            {/* Horizontal Category Sub-Tabs (Shared across Places & Products) */}
            <div className="category-pills-wrapper" style={{ margin: '4px 0 12px 0' }}>
              {scrollState.categories?.left && (
                <button
                  type="button"
                  aria-label="Scroll categories left"
                  className="category-pill-arrow left desktop-ui"
                  onClick={() => scrollSwimlane('categories', 'left')}
                >
                  <MdChevronLeft size={22} />
                </button>
              )}

              <div
                ref={el => { swimlaneRefs.current['categories'] = el; }}
                onScroll={() => checkScrollVisibility('categories')}
                onMouseDown={(e) => handleDragStart(e, 'categories')}
                onMouseLeave={handleDragEnd}
                onMouseUp={handleDragEnd}
                onMouseMove={handleDragMove}
                className={`custom-scrollbar category-pills-track${scrollState.categories?.left ? ' has-left-arrow' : ''}${scrollState.categories?.right ? ' has-right-arrow' : ''}`}
                style={{
                  display: 'flex',
                  gap: '8px',
                  overflowX: 'auto',
                  width: '100%',
                  cursor: 'grab',
                  userSelect: 'none'
                }}
              >
                {CATEGORIES.map(cat => {
                  const isActive = filters.category === cat.name;
                  return (
                    <button
                      key={`cat-tab-${cat.name}`}
                      onClick={() => {
                        setFilters(prev => ({ ...prev, category: cat.name }));
                        setFocusedSwimlane(null);
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '8px 14px',
                        borderRadius: '999px',
                        border: isActive ? '1.5px solid var(--brand-primary)' : '1px solid var(--border-color)',
                        backgroundColor: isActive ? 'var(--brand-primary)' : 'var(--surface-color)',
                        color: isActive ? 'white' : 'var(--text-main)',
                        fontWeight: '800',
                        fontSize: '13px',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                        transition: 'all 0.2s',
                        boxShadow: isActive ? '0 4px 10px rgba(37,99,235,0.2)' : 'none'
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', color: isActive ? 'white' : 'var(--brand-primary)' }}>
                        {cat.icon}
                      </span>
                      {cat.name}
                    </button>
                  );
                })}
              </div>

              {scrollState.categories?.right && (
                <button
                  type="button"
                  aria-label="Scroll categories right"
                  className="category-pill-arrow right desktop-ui"
                  onClick={() => scrollSwimlane('categories', 'right')}
                >
                  <MdChevronRight size={22} />
                </button>
              )}
            </div>

            {/* ====== VIEW: PLACES ====== */}
            {viewMode === 'places' && (
              <>
                {/* 1. "SEE ALL" FOCUSED VIEW (Triggered from Swimlanes) */}
                {focusedSwimlane ? (
                   <div style={{ paddingTop: '20px' }}>
                     {/* 🚀 BACK BUTTON NOW SCROLLS WITH CONTENT BELOW THE HEADER */}
                     <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px', padding: '0 16px' }}>
                       <button onClick={() => setFocusedSwimlane(null)} style={{ background: 'var(--surface-color)', border: '1px solid var(--border-color)', borderRadius: '50%', width: '40px', height: '40px', display: 'flex', justifyContent: 'center', alignItems: 'center', cursor: 'pointer', color: 'var(--text-main)', boxShadow: '0 4px 10px rgba(0,0,0,0.05)', transition: 'transform 0.2s' }} onMouseEnter={e => e.currentTarget.style.transform='scale(1.05)'} onMouseLeave={e => e.currentTarget.style.transform='scale(1)'}>
                         <MdArrowBack size={24} />
                       </button>
                       <h2 style={{ margin: 0, fontSize: '22px', fontWeight: '900', color: 'var(--text-main)', letterSpacing: '-0.5px' }}>
                         {focusedSwimlane === 'near' && 'Near You'}
                         {focusedSwimlane === 'top' && 'Top Rated Locals'}
                         {focusedSwimlane === 'new' && 'Just Opened'}
                       </h2>
                     </div>
                     
                     <div className="desktop-ui">
                       <div className="grid-container" style={{ padding: '0 16px' }}>
                          {focusedSwimlane === 'near' && allNearYouStores.map((store, i) => renderDesktopStoreCard(store, i, false))}
                          {focusedSwimlane === 'top' && allTopRatedStores.map((store, i) => renderDesktopStoreCard(store, i, false))}
                          {focusedSwimlane === 'new' && allNewlyAddedStores.map((store, i) => renderDesktopStoreCard(store, i, false))}
                       </div>
                     </div>
                     <div className="mobile-ui-block">
                       <div style={{ display: 'flex', flexDirection: 'column', padding: '0 16px' }}>
                          {focusedSwimlane === 'near' && allNearYouStores.map((store, i) => renderMobileStoreCard(store, i))}
                          {focusedSwimlane === 'top' && allTopRatedStores.map((store, i) => renderMobileStoreCard(store, i))}
                          {focusedSwimlane === 'new' && allNewlyAddedStores.map((store, i) => renderMobileStoreCard(store, i))}
                       </div>
                     </div>
                   </div>
                ) : 
                /* 2. MAIN FEED VIEW (When no category or search is active) */
                (filters.category === 'All' && searchTerm === '') ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '40px', paddingTop: '20px' }}>
                    
                    {/* Swimlane 1: Near You */}
                    {allNearYouStores.length > 0 && (
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', padding: '0 16px' }}>
                          <h2 style={{ margin: 0, fontSize: '20px', fontWeight: '900', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}><MdLocationOn color="var(--brand-primary)" /> Near You</h2>
                          <button onClick={() => setFocusedSwimlane('near')} style={{ background: 'none', border: 'none', color: 'var(--brand-primary)', fontWeight: '800', fontSize: '14px', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>See All <MdChevronRight size={20} /></button>
                        </div>
                        <div className="desktop-ui swimlane-wrapper">
                          {scrollState.near.left && <button className="swimlane-arrow left" onClick={() => scrollSwimlane('near', 'left')}><MdChevronLeft size={24}/></button>}
                          <div className="swimlane-container custom-scrollbar" ref={el => swimlaneRefs.current['near'] = el} onScroll={() => checkScrollVisibility('near')} onMouseDown={(e) => handleDragStart(e, 'near')} onMouseLeave={handleDragEnd} onMouseUp={handleDragEnd} onMouseMove={handleDragMove} style={{ padding: '0 16px' }}>
                            {allNearYouStores.slice(0, 8).map((store, i) => renderDesktopStoreCard(store, i, true))}
                          </div>
                          {scrollState.near.right && <button className="swimlane-arrow right" onClick={() => scrollSwimlane('near', 'right')}><MdChevronRight size={24}/></button>}
                        </div>
                        <div className="mobile-ui-block">
                          <div style={{ display: 'flex', flexDirection: 'column', padding: '0 16px' }}>
                            {/* 🚀 TRUE VERTICAL LIST ON MOBILE (Max 5 items) */}
                            {allNearYouStores.slice(0, 5).map((store, i) => renderMobileStoreCard(store, i))}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Swimlane 2: Top Rated */}
                    {allTopRatedStores.length > 0 && (
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', padding: '0 16px' }}>
                          <h2 style={{ margin: 0, fontSize: '20px', fontWeight: '900', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}><MdStar color="var(--brand-primary)" /> Top Rated Locals</h2>
                          <button onClick={() => setFocusedSwimlane('top')} style={{ background: 'none', border: 'none', color: 'var(--brand-primary)', fontWeight: '800', fontSize: '14px', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>See All <MdChevronRight size={20} /></button>
                        </div>
                        <div className="desktop-ui swimlane-wrapper">
                          {scrollState.top.left && <button className="swimlane-arrow left" onClick={() => scrollSwimlane('top', 'left')}><MdChevronLeft size={24}/></button>}
                          <div className="swimlane-container custom-scrollbar" ref={el => swimlaneRefs.current['top'] = el} onScroll={() => checkScrollVisibility('top')} onMouseDown={(e) => handleDragStart(e, 'top')} onMouseLeave={handleDragEnd} onMouseUp={handleDragEnd} onMouseMove={handleDragMove} style={{ padding: '0 16px' }}>
                            {allTopRatedStores.slice(0, 8).map((store, i) => renderDesktopStoreCard(store, i, true))}
                          </div>
                          {scrollState.top.right && <button className="swimlane-arrow right" onClick={() => scrollSwimlane('top', 'right')}><MdChevronRight size={24}/></button>}
                        </div>
                        <div className="mobile-ui-block">
                          <div style={{ display: 'flex', flexDirection: 'column', padding: '0 16px' }}>
                            {allTopRatedStores.slice(0, 5).map((store, i) => renderMobileStoreCard(store, i))}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Swimlane 3: Newly Added */}
                    {allNewlyAddedStores.length > 0 && (
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', padding: '0 16px' }}>
                          <h2 style={{ margin: 0, fontSize: '20px', fontWeight: '900', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}><MdCheckCircle color="var(--brand-primary)" /> Just Opened</h2>
                          <button onClick={() => setFocusedSwimlane('new')} style={{ background: 'none', border: 'none', color: 'var(--brand-primary)', fontWeight: '800', fontSize: '14px', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>See All <MdChevronRight size={20} /></button>
                        </div>
                        <div className="desktop-ui swimlane-wrapper">
                          {scrollState.new.left && <button className="swimlane-arrow left" onClick={() => scrollSwimlane('new', 'left')}><MdChevronLeft size={24}/></button>}
                          <div className="swimlane-container custom-scrollbar" ref={el => swimlaneRefs.current['new'] = el} onScroll={() => checkScrollVisibility('new')} onMouseDown={(e) => handleDragStart(e, 'new')} onMouseLeave={handleDragEnd} onMouseUp={handleDragEnd} onMouseMove={handleDragMove} style={{ padding: '0 16px' }}>
                            {allNewlyAddedStores.slice(0, 8).map((store, i) => renderDesktopStoreCard(store, i, true))}
                          </div>
                          {scrollState.new.right && <button className="swimlane-arrow right" onClick={() => scrollSwimlane('new', 'right')}><MdChevronRight size={24}/></button>}
                        </div>
                        <div className="mobile-ui-block">
                          <div style={{ display: 'flex', flexDirection: 'column', padding: '0 16px' }}>
                            {allNewlyAddedStores.slice(0, 5).map((store, i) => renderMobileStoreCard(store, i))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  /* 3. FILTERED GRID VIEW (When a category is picked or search is active) */
                  <div style={{ paddingTop: '20px' }}>
                    <h2 style={{ fontSize: '22px', fontWeight: '900', color: 'var(--text-main)', marginBottom: '20px', padding: '0 16px' }}>
                      {searchTerm ? `Search Results` : `${filters.category} Places`}
                    </h2>
                    {filteredStores.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)', border: '1px dashed var(--border-color)', borderRadius: '16px', margin: '0 16px' }}>
                        <MdStorefront size={48} style={{ opacity: 0.3, marginBottom: '12px' }} />
                        <p style={{ margin: '0 0 16px 0', fontWeight: '700', fontSize: '16px' }}>No places found matching your filters.</p>
                        <button
                          onClick={() => {
                            setFilters({ category: 'All', distance: 10, minRating: 0, openNow: false });
                            setSearchTerm('');
                          }}
                          style={{ padding: '10px 20px', backgroundColor: 'var(--brand-primary)', color: 'white', border: 'none', borderRadius: '10px', fontWeight: '800', fontSize: '13px', cursor: 'pointer' }}
                        >
                          Clear Filters
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="desktop-ui">
                          <div className="grid-container" style={{ padding: '0 16px' }}>
                            {filteredStores.map((store, i) => renderDesktopStoreCard(store, i, false))}
                          </div>
                        </div>
                        <div className="mobile-ui-block">
                          <div style={{ padding: '0 16px' }}>
                            {filteredStores.map((store, i) => renderMobileStoreCard(store, i))}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </>
            )}

            {/* ====== VIEW: PRODUCTS (GRID) ====== */}
            {viewMode === 'products' && (
              <div style={{ paddingTop: '4px' }}>
                {filteredItems.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-muted)', border: '1px dashed var(--border-color)', borderRadius: '16px', margin: '0 16px' }}>
                    <MdLocalOffer size={48} style={{ opacity: 0.3, marginBottom: '12px' }} />
                    <p style={{ margin: '0 0 16px 0', fontWeight: '700', fontSize: '16px' }}>No items found matching your filters.</p>
                    <button
                      onClick={() => {
                        setFilters({ category: 'All', distance: 10, minRating: 0, openNow: false });
                        setSearchTerm('');
                      }}
                      style={{ padding: '10px 20px', backgroundColor: 'var(--brand-primary)', color: 'white', border: 'none', borderRadius: '10px', fontWeight: '800', fontSize: '13px', cursor: 'pointer' }}
                    >
                      Clear Filters
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="desktop-ui">
                      <div className="grid-container" style={{ padding: '0 16px' }}>
                        {filteredItems.map(item => renderItemCard(item))}
                      </div>
                    </div>
                    <div className="mobile-ui-block">
                      <div style={{ display: 'flex', flexDirection: 'column', padding: '0 16px', gap: '12px' }}>
                        {filteredItems.map(item => renderItemCard(item))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}