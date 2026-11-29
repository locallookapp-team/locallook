import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { renderToString } from 'react-dom/server';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { supabase } from '../supabaseClient'; 
import { CustomMapPin } from '../components/MapMarkers';
import { MdOutlineNearMe, MdChevronLeft, MdLocationOn, MdExpandMore, MdCheck } from "react-icons/md";

const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN || '';
if (MAPBOX_TOKEN) {
  mapboxgl.accessToken = MAPBOX_TOKEN;
}

const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://locallook-api.onrender.com';
const MAX_STORE_NAME = 50;
const MAX_STORE_DESC = 250;

const fetchAddressFromCoords = async (lng, lat) => {
  if (!MAPBOX_TOKEN) return '';
  try {
    const res = await fetch(`https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?access_token=${MAPBOX_TOKEN}`);
    const data = await res.json();
    const feature = data.features?.[0];
    
    if (!feature) return '';
    
    let address = feature.place_name || '';
    
    if (feature.text && feature.context && feature.context.length > 0) {
      const nextPart = feature.context[0].text;
      const missingCommaStr = `${feature.text} ${nextPart}`;
      
      if (address.includes(missingCommaStr)) {
        address = address.replace(missingCommaStr, `${feature.text}, ${nextPart}`);
      }
    }
    
    return address;
  } catch (e) {
    console.error("Geocoding error:", e);
    return '';
  }
};

const BUSINESS_TAXONOMY = {
  'Food & Dining': [
    'Restaurant', 'Fast Food', 'Carinderia / Eatery', 'Cafe / Coffee Shop', 
    'Bakery / Pastry Shop', 'Snack House / Grill', 'Food Cart / Street Food', 
    'Catering Service'
  ],
  'Grocery & Retail': [
    'Supermarket', 'Grocery Store', 'Convenience Store', 'Sari-Sari Store', 
    'Water Refilling Station', 'Rice Dealer', 'Meat Shop / Butcher', 'Fresh Produce / Market Stall', 
    'Hardware & Construction Supply', 'Agri-Vet Supply', 'Pet Shop', 
    'Pharmacy / Drugstore', 'Bookstore / School Supply', 'Gift & Flower Shop', 
    'Furniture Store', 'Appliance Store', 'Electronics & Gadgets', 
    'Clothing / Apparel Boutique', 'Ukay-Ukay', 'Jewelry & Watches', 'LPG Dealer'
  ],
  'Beauty & Personal Care': [
    'Beauty Salon', 'Barbershop', 'Massage / Spa', 'Skin Care Clinic', 
    'Tattoo Studio', 'Beauty Supply Store'
  ],
  'Health & Medical': [
    'Hospital', 'Medical Clinic', 'Dental Clinic', 'Optical Clinic', 
    'Diagnostic Clinic / Lab', 'Veterinary Clinic', 'Gym / Fitness Center'
  ],
  'Automotive': [
    'Gas Station', 'Car Dealer', 'Motorcycle Dealer', 
    'Auto / Motorcycle Repair & Parts', 'Vulcanizing / Tire Shop', 
    'Car Wash / Detailing', 'Driving School'
  ],
  'Travel & Accommodation': [
    'Hotel', 'Resort', 'Inn / Guesthouse', 'Travel Agency', 'Vehicle Rental'
  ],
  'Home & Professional Services': [
    'Laundry Shop', 'Tailor / Dress Shop', 
    'Printing / Copy Center', 'Gadget Repair', 'Appliance / AC Repair', 
    'Home Repair / Handyman', 'Glass & Aluminum', 'Courier & Freight Service', 
    'Internet Cafe', 'Photography / Video Studio', 'Event Services & Rentals', 
    'IT Services'
  ],
  'Financial & Business': [
    'Bank / ATM', 'Pawnshop / Remittance', 'Money Changer', 
    'Lending / Cooperative', 'Insurance Agency', 'Law & Accounting Office', 
    'Real Estate Office'
  ]
};

export default function CreateBusinessPage() {
  const navigate = useNavigate();
  const [isVerifying, setIsVerifying] = useState(true); 
  const [isLoading, setIsLoading] = useState(false);
  const [existingStores, setExistingStores] = useState([]);
  const [zoom, setZoom] = useState(15.5);
  const [isLocatingMerchant, setIsLocatingMerchant] = useState(false);
  const [showPermissionModal, setShowPermissionModal] = useState(false);
  const [openStoreDropdown, setOpenStoreDropdown] = useState(null);
  
  // 🚀 NEW: State to track if the merchant agreed to the Terms of Service
  const [agreedToTos, setAgreedToTos] = useState(false);
  
  const [newStoreData, setNewStoreData] = useState({
    store_name: '',
    store_category: 'Food & Dining',
    industry: BUSINESS_TAXONOMY['Food & Dining'][0],
    description: '',
    phone: '',
    email: '',
    website: '',
    lat: '',
    lng: '',
    showPhone: false,
    showEmail: false,
    showWebsite: false,
    showAddress: false,
    addressText: ''
  });

  const mapContainer = useRef(null);
  const map = useRef(null);
  const newPinRef = useRef(null);
  const existingMarkersRef = useRef({});
  
  const newStoreRef = useRef(newStoreData);
  useEffect(() => { newStoreRef.current = newStoreData; }, [newStoreData]);

  useEffect(() => {
    const checkKycStatus = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        navigate('/login');
        return;
      }

      const { data, error } = await supabase
        .from('merchant_profiles')
        .select('kyc_status')
        .eq('id', session.user.id)
        .maybeSingle();

      if (!data || data.kyc_status !== 'approved') {
        navigate('/identity-verification');
      } else {
        setIsVerifying(false);
      }
    };

    checkKycStatus();
  }, [navigate]);

  useEffect(() => {
    if (isVerifying) return; 

    const fetchExistingLocations = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/stores`);
        if (res.ok) {
          const data = await res.json();
          const validLocations = data.filter(s => s.lat != null && s.lng != null);
          setExistingStores(validLocations);
        }
      } catch (err) {
        console.error("Error fetching existing stores:", err);
      }
    };
    fetchExistingLocations();
  }, [isVerifying]);

  useEffect(() => {
    if (isVerifying) return; 

    if (mapContainer.current && !map.current) {
      map.current = new mapboxgl.Map({
        container: mapContainer.current,
        style: 'mapbox://styles/locallook/cmqttzcqe004h01rc8ya580zb',
        center: [121.9823, 12.3985], 
        zoom: 15.5,
        pitch: 60,
        attributionControl: false 
      });
      map.current.addControl(new mapboxgl.NavigationControl({ showZoom: false, visualizePitch: true }), 'bottom-right');

      map.current.on('zoom', () => setZoom(map.current.getZoom()));
      
      map.current.on('click', async (e) => {
        const lng = e.lngLat.lng.toFixed(6);
        const lat = e.lngLat.lat.toFixed(6);
        
        let addressText = newStoreRef.current.addressText;
        if (newStoreRef.current.showAddress) {
          addressText = await fetchAddressFromCoords(lng, lat);
        }

        setNewStoreData(prev => ({ ...prev, lat, lng, addressText }));
      });
    }

    return () => {
      if (map.current) {
        map.current.remove();
        map.current = null;
        newPinRef.current = null;
        existingMarkersRef.current = {};
      }
    };
  }, [isVerifying]);

  useEffect(() => {
    if (!map.current) return;
    const isZoomedOut = zoom < 15.5;

    existingStores.forEach(store => {
      if (!store.lng || !store.lat) return;
      const htmlString = renderToString(
        <CustomMapPin 
          category={store.store_category} 
          industry={store.industry} 
          storeName={store.store_name} 
          showLabel={zoom >= 16.5} 
          isDotMode={isZoomedOut} 
          size={28} 
        />
      );

      if (!existingMarkersRef.current[store.id]) {
        const el = document.createElement('div');
        el.style.opacity = '0.6'; 
        el.style.cursor = 'not-allowed';
        el.innerHTML = htmlString;
        
        const marker = new mapboxgl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat([store.lng, store.lat])
          .addTo(map.current);
          
        existingMarkersRef.current[store.id] = marker;
      } else {
        existingMarkersRef.current[store.id].getElement().innerHTML = htmlString;
      }
    });
  }, [existingStores, zoom]);

  useEffect(() => {
    if (!map.current || !newStoreData.lat || !newStoreData.lng) return;

    const isZoomedOut = zoom < 15.5;
    const htmlString = renderToString(
      <CustomMapPin 
        category={newStoreData.store_category} 
        industry={newStoreData.industry} 
        storeName={newStoreData.store_name || "New Location"} 
        showLabel={zoom >= 16.5} 
        isDotMode={isZoomedOut} 
        size={34} 
      />
    );

    if (!newPinRef.current) {
      const el = document.createElement('div');
      el.style.zIndex = '99999'; 
      el.innerHTML = htmlString;
      
      newPinRef.current = new mapboxgl.Marker({ element: el, anchor: 'bottom', draggable: true })
        .setLngLat([newStoreData.lng, newStoreData.lat])
        .addTo(map.current);
        
      newPinRef.current.on('dragend', async () => {
        const lngLat = newPinRef.current.getLngLat();
        const lng = lngLat.lng.toFixed(6);
        const lat = lngLat.lat.toFixed(6);
        
        let addressText = newStoreRef.current.addressText;
        if (newStoreRef.current.showAddress) {
          addressText = await fetchAddressFromCoords(lng, lat);
        }
        setNewStoreData(prev => ({ ...prev, lat, lng, addressText }));
      });
    } else {
      newPinRef.current.getElement().innerHTML = htmlString;
      newPinRef.current.setLngLat([newStoreData.lng, newStoreData.lat]);
    }
  }, [newStoreData.lat, newStoreData.lng, newStoreData.store_name, newStoreData.store_category, newStoreData.industry, zoom]);


  const handleLocateMerchant = () => {
    if (!navigator.geolocation || !map.current) return;

    setIsLocatingMerchant(true);

    const handleSuccess = async (pos) => {
      const { longitude, latitude } = pos.coords;
      const lng = longitude.toFixed(6);
      const lat = latitude.toFixed(6);

      map.current.once('moveend', () => setIsLocatingMerchant(false));
      map.current.flyTo({
        center: [parseFloat(lng), parseFloat(lat)],
        zoom: 18.5,
        speed: 1.5,
        essential: true
      });

      let addressText = newStoreRef.current.addressText;
      if (newStoreRef.current.showAddress) {
        addressText = await fetchAddressFromCoords(lng, lat);
      }
      setNewStoreData(prev => ({ ...prev, lat, lng, addressText }));

      // Safety reset if map is already centered on those exact coordinates
      setTimeout(() => setIsLocatingMerchant(false), 1500);
    };

    const handleError = (err) => {
      console.warn('High accuracy failed, falling back to basic location...', err.message);

      navigator.geolocation.getCurrentPosition(
        handleSuccess,
        (fallbackErr) => {
          setIsLocatingMerchant(false);
          if (navigator.permissions) {
            navigator.permissions.query({ name: 'geolocation' }).then((result) => {
              if (result.state === 'denied') {
                setShowPermissionModal(true);
              }
            });
          } else if (fallbackErr.code === 1) {
            setShowPermissionModal(true);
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

  const handleCategoryChange = (e) => {
    const newCategory = e.target.value;
    setNewStoreData({
      ...newStoreData,
      store_category: newCategory,
      industry: BUSINESS_TAXONOMY[newCategory][0] 
    });
  };

  const handleCoordChange = (field, value) => {
    setNewStoreData(prev => ({ ...prev, [field]: value }));
    
    const num = parseFloat(value);
    if (!isNaN(num)) {
      const targetLat = field === 'lat' ? num : parseFloat(newStoreData.lat);
      const targetLng = field === 'lng' ? num : parseFloat(newStoreData.lng);
      
      if (!isNaN(targetLat) && !isNaN(targetLng) && map.current) {
         map.current.flyTo({ center: [targetLng, targetLat], zoom: 16.5, speed: 1.2 });
      }
    }
  };

  const handleCreateStore = async (e) => {
    e.preventDefault();
    if (!newStoreData.lat || !newStoreData.lng) {
      return alert("Please drop a pin on the map to mark your location!");
    }
    if (!newStoreData.store_category) {
      return alert("Please select a store category.");
    }
    if (!newStoreData.industry) {
      return alert("Please select an industry.");
    }
    
    setIsLoading(true);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Authentication required.");

      const cleanStoreData = {
        ...newStoreData,
        store_name: newStoreData.store_name.trim().slice(0, MAX_STORE_NAME),
        description: newStoreData.description.trim().slice(0, MAX_STORE_DESC),
        user_id: session.user.id,
        tos_accepted_at: new Date().toISOString()
      };

      const response = await fetch(`${API_BASE_URL}/api/stores`, { 
        method: 'POST', 
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}` 
        }, 
        body: JSON.stringify(cleanStoreData) 
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || "Failed to create store");
      }
      
      const createdStore = await response.json();

      const newTheme = { 
        primaryColor: '#2563EB', layout: 'grid', categoryOrder: [], 
        showPhone: newStoreData.showPhone, showEmail: newStoreData.showEmail, 
        showWebsite: newStoreData.showWebsite, showAddress: newStoreData.showAddress, 
        addressText: newStoreData.addressText 
      };
      
      await fetch(`${API_BASE_URL}/api/stores/${createdStore.id}/theme`, { 
        method: 'PATCH', 
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}` 
        }, 
        body: JSON.stringify({ theme_settings: newTheme }) 
      });

      window.location.href = '/dashboard';

    } catch (err) {
      alert(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const labelStyle = { fontSize: '11px', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase' };
  const inputStyle = { padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--border-color)', fontSize: '13.5px', fontWeight: '500', outline: 'none', backgroundColor: 'var(--bg-color)', color: 'var(--text-main)', width: '100%', boxSizing: 'border-box' };

  if (isVerifying) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', backgroundColor: 'var(--bg-color)', color: 'var(--text-muted)', fontWeight: 'bold' }}>
        Verifying security clearance...
      </div>
    );
  }

  return (
    <div
      onClick={() => setOpenStoreDropdown(null)}
      style={{ display: 'flex', flexDirection: 'column', height: '100vh', width: '100%', backgroundColor: 'var(--bg-color)', color: 'var(--text-main)', padding: '24px', boxSizing: 'border-box' }}
    >
      
      <style>{`
        .mapboxgl-ctrl-bottom-left, .mapboxgl-ctrl-bottom-right, .mapboxgl-ctrl-logo, .mapboxgl-ctrl-attrib { 
          display: none !important; 
        }
        .custom-scrollbar {
          scrollbar-width: thin;
          scrollbar-color: #2563EB transparent;
        }
        .custom-scrollbar::-webkit-scrollbar { height: 6px; width: 6px; display: block; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; border-radius: 999px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #2563EB; border-radius: 999px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #1D4ED8; }
      `}</style>

      {showPermissionModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.7)', backdropFilter: 'blur(4px)', zIndex: 999999, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <div style={{ backgroundColor: 'var(--surface-color)', border: '1px solid var(--border-color)', padding: '24px', borderRadius: '24px', width: '90%', maxWidth: '340px', boxShadow: '0 20px 40px rgba(0,0,0,0.4)', textAlign: 'center' }}>
            <div style={{ width: '56px', height: '56px', backgroundColor: 'rgba(239, 68, 68, 0.15)', borderRadius: '50%', display: 'flex', justifyContent: 'center', alignItems: 'center', margin: '0 auto 16px auto' }}>
              <MdLocationOn size={32} color="#EF4444" />
            </div>
            <h3 style={{ margin: '0 0 12px 0', fontSize: '18px', fontWeight: '800', color: 'var(--text-main)' }}>Location Access Disabled</h3>
            <p style={{ margin: '0 0 24px 0', fontSize: '14px', color: 'var(--text-muted)', lineHeight: '1.5', fontWeight: '500' }}>
              To pin your store's current coordinates, LocalLook needs access to your location. <br/><br/>
              Please enable location services in your device or browser settings, and try again.
            </p>
            <button
              type="button"
              onClick={() => setShowPermissionModal(false)}
              style={{ width: '100%', padding: '14px', backgroundColor: 'var(--brand-primary)', color: '#FFFFFF', border: 'none', borderRadius: '12px', fontWeight: '800', fontSize: '15px', cursor: 'pointer', boxShadow: '0 4px 12px rgba(37, 99, 235, 0.25)' }}
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Back Button */}
      <div style={{ width: '100%', maxWidth: '940px', margin: '0 auto 12px auto' }}>
         <button onClick={() => navigate('/dashboard')} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--text-muted)', fontWeight: 'bold', fontSize: '13px' }}>
            <MdChevronLeft size={18} /> Back to Dashboard
         </button>
      </div>

      <div style={{ width: '100%', maxWidth: '940px', margin: '0 auto', display: 'flex', gap: '24px', flexWrap: 'wrap', height: 'calc(100% - 32px)' }}>
        
        {/* LEFT PANEL (FORM CARD) */}
        <div
          className="custom-scrollbar"
          onClick={(e) => e.stopPropagation()}
          style={{ flex: '1 1 360px', backgroundColor: 'var(--surface-color)', padding: '24px', borderRadius: '16px', boxShadow: '0 8px 24px rgba(0,0,0,0.2)', border: '1px solid var(--border-color)', overflowY: 'auto', height: '100%', boxSizing: 'border-box' }}
        >
          <h2 style={{ marginTop: 0, color: 'var(--text-main)', fontSize: '20px', fontWeight: '900' }}>Register New Location</h2>
          <p style={{ margin: '0 0 16px 0', color: 'var(--text-muted)', fontSize: '12px', lineHeight: '1.5' }}>Fill out the details and drop a pin on the map to claim your spot.</p>
          
          <form onSubmit={handleCreateStore} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                <label style={{ fontSize: '12px', fontWeight: 'bold', color: 'var(--text-muted)' }}>Store Name</label>
                <span style={{ fontSize: '11px', fontWeight: '700', fontVariantNumeric: 'tabular-nums', color: newStoreData.store_name.length >= MAX_STORE_NAME ? '#EF4444' : 'var(--text-muted)' }}>
                  {newStoreData.store_name.length} / {MAX_STORE_NAME}
                </span>
              </div>
              <input
                type="text"
                placeholder="Store Name"
                required
                maxLength={MAX_STORE_NAME}
                value={newStoreData.store_name}
                onChange={(e) => setNewStoreData({ ...newStoreData, store_name: e.target.value.slice(0, MAX_STORE_NAME) })}
                style={{ padding: '12px', border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-color)', color: 'var(--text-main)', borderRadius: '10px', width: '100%', boxSizing: 'border-box', fontSize: '14px', outline: 'none' }}
              />
            </div>
            
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 150px', position: 'relative' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', color: 'var(--text-muted)', marginBottom: '5px' }}>Category</label>
                <button
                  type="button"
                  onClick={() => setOpenStoreDropdown(openStoreDropdown === 'category' ? null : 'category')}
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    border: openStoreDropdown === 'category' ? '1.5px solid var(--brand-primary)' : '1px solid var(--border-color)',
                    backgroundColor: 'var(--bg-color)',
                    color: newStoreData.store_category ? 'var(--text-main)' : 'var(--text-muted)',
                    borderRadius: '10px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '8px',
                    cursor: 'pointer',
                    fontSize: '13.5px',
                    fontWeight: '600',
                    textAlign: 'left',
                    transition: 'border-color 0.15s'
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {newStoreData.store_category || 'Select Category'}
                  </span>
                  <MdExpandMore
                    size={20}
                    color="var(--text-muted)"
                    style={{ flexShrink: 0, transform: openStoreDropdown === 'category' ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}
                  />
                </button>

                {openStoreDropdown === 'category' && (
                  <div
                    className="custom-scrollbar"
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 6px)',
                      left: 0,
                      right: 0,
                      backgroundColor: 'var(--surface-color)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '12px',
                      boxShadow: '0 12px 28px rgba(0,0,0,0.35)',
                      zIndex: 120,
                      maxHeight: '210px',
                      overflowY: 'auto',
                      padding: '6px'
                    }}
                  >
                    {Object.keys(BUSINESS_TAXONOMY).map(cat => {
                      const isSelected = newStoreData.store_category === cat;
                      return (
                        <div
                          key={cat}
                          onClick={() => {
                            setNewStoreData({ ...newStoreData, store_category: cat, industry: '' });
                            setOpenStoreDropdown('industry');
                          }}
                          onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.backgroundColor = 'var(--surface-hover)'; }}
                          onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent'; }}
                          style={{
                            padding: '10px 12px',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            fontSize: '13px',
                            fontWeight: isSelected ? '800' : '600',
                            color: isSelected ? '#2563EB' : 'var(--text-main)',
                            backgroundColor: isSelected ? 'rgba(37, 99, 235, 0.15)' : 'transparent',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            transition: 'background-color 0.15s'
                          }}
                        >
                          <span>{cat}</span>
                          {isSelected && <MdCheck size={16} color="#2563EB" />}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div style={{ flex: '1 1 150px', position: 'relative' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', color: 'var(--text-muted)', marginBottom: '5px' }}>Industry</label>
                <button
                  type="button"
                  disabled={!newStoreData.store_category}
                  onClick={() => setOpenStoreDropdown(openStoreDropdown === 'industry' ? null : 'industry')}
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    border: openStoreDropdown === 'industry' ? '1.5px solid var(--brand-primary)' : '1px solid var(--border-color)',
                    backgroundColor: 'var(--bg-color)',
                    color: newStoreData.industry ? 'var(--text-main)' : 'var(--text-muted)',
                    borderRadius: '10px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '8px',
                    cursor: newStoreData.store_category ? 'pointer' : 'not-allowed',
                    opacity: newStoreData.store_category ? 1 : 0.6,
                    fontSize: '13.5px',
                    fontWeight: '600',
                    textAlign: 'left',
                    transition: 'border-color 0.15s'
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {newStoreData.industry || 'Select Industry'}
                  </span>
                  <MdExpandMore
                    size={20}
                    color="var(--text-muted)"
                    style={{ flexShrink: 0, transform: openStoreDropdown === 'industry' ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}
                  />
                </button>

                {openStoreDropdown === 'industry' && newStoreData.store_category && (
                  <div
                    className="custom-scrollbar"
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 6px)',
                      left: 0,
                      right: 0,
                      backgroundColor: 'var(--surface-color)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '12px',
                      boxShadow: '0 12px 28px rgba(0,0,0,0.35)',
                      zIndex: 120,
                      maxHeight: '210px',
                      overflowY: 'auto',
                      padding: '6px'
                    }}
                  >
                    {(BUSINESS_TAXONOMY[newStoreData.store_category] || []).map(ind => {
                      const isSelected = newStoreData.industry === ind;
                      return (
                        <div
                          key={ind}
                          onClick={() => {
                            setNewStoreData({ ...newStoreData, industry: ind });
                            setOpenStoreDropdown(null);
                          }}
                          onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.backgroundColor = 'var(--surface-hover)'; }}
                          onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent'; }}
                          style={{
                            padding: '10px 12px',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            fontSize: '13px',
                            fontWeight: isSelected ? '800' : '600',
                            color: isSelected ? '#2563EB' : 'var(--text-main)',
                            backgroundColor: isSelected ? 'rgba(37, 99, 235, 0.15)' : 'transparent',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            transition: 'background-color 0.15s'
                          }}
                        >
                          <span>{ind}</span>
                          {isSelected && <MdCheck size={16} color="#2563EB" />}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                <label style={{ fontSize: '12px', fontWeight: 'bold', color: 'var(--text-muted)' }}>Store Description</label>
                <span style={{ fontSize: '11px', fontWeight: '700', fontVariantNumeric: 'tabular-nums', color: newStoreData.description.length >= MAX_STORE_DESC ? '#EF4444' : newStoreData.description.length >= 220 ? '#F59E0B' : 'var(--text-muted)' }}>
                  {newStoreData.description.length} / {MAX_STORE_DESC}
                </span>
              </div>
              <textarea
                placeholder="Store Description (Optional)"
                maxLength={MAX_STORE_DESC}
                value={newStoreData.description}
                onChange={(e) => setNewStoreData({ ...newStoreData, description: e.target.value.slice(0, MAX_STORE_DESC) })}
                style={{ padding: '12px', border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-color)', color: 'var(--text-main)', borderRadius: '10px', width: '100%', boxSizing: 'border-box', minHeight: '84px', fontFamily: 'inherit', fontSize: '14px', lineHeight: '1.5', resize: 'vertical', outline: 'none' }}
              />
            </div>
            
            <div style={{ padding: '14px', backgroundColor: 'var(--surface-hover)', borderRadius: '12px', border: '1px solid var(--border-color)' }}>
              <h4 style={{ margin: '0 0 10px 0', fontSize: '13.5px', color: 'var(--text-main)' }}>Contact Details</h4>
              
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--text-main)', cursor: 'pointer', marginBottom: newStoreData.showPhone ? '10px' : '5px', fontWeight: 'bold' }}><input type="checkbox" checked={newStoreData.showPhone} onChange={(e) => setNewStoreData({...newStoreData, showPhone: e.target.checked})} /> Show Phone Number</label>
              {newStoreData.showPhone && (
                <div style={{ marginBottom: '12px' }}>
                  <input type="tel" pattern="[0-9]*" placeholder="e.g. 09123456789" value={newStoreData.phone} onChange={e => setNewStoreData({...newStoreData, phone: e.target.value.replace(/\D/g, '')})} style={{ padding: '10px', border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-color)', color: 'var(--text-main)', borderRadius: '8px', width: '100%', boxSizing: 'border-box', fontSize: '13px' }} />
                </div>
              )}
              
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--text-main)', cursor: 'pointer', marginBottom: newStoreData.showEmail ? '10px' : '5px', fontWeight: 'bold' }}><input type="checkbox" checked={newStoreData.showEmail} onChange={(e) => setNewStoreData({...newStoreData, showEmail: e.target.checked})} /> Show Email</label>
              {newStoreData.showEmail && (
                <div style={{ marginBottom: '12px' }}>
                  <input type="email" placeholder="Business Email" value={newStoreData.email} onChange={e => setNewStoreData({...newStoreData, email: e.target.value})} style={{ padding: '10px', border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-color)', color: 'var(--text-main)', borderRadius: '8px', width: '100%', boxSizing: 'border-box', fontSize: '13px' }} />
                </div>
              )}

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--text-main)', cursor: 'pointer', marginBottom: newStoreData.showWebsite ? '10px' : '5px', fontWeight: 'bold' }}><input type="checkbox" checked={newStoreData.showWebsite} onChange={(e) => setNewStoreData({...newStoreData, showWebsite: e.target.checked})} /> Show Website Link</label>
              {newStoreData.showWebsite && (
                <div style={{ marginBottom: '12px' }}>
                  <input type="url" placeholder="https://yourstore.com" value={newStoreData.website} onChange={e => setNewStoreData({...newStoreData, website: e.target.value})} style={{ padding: '10px', border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-color)', color: 'var(--text-main)', borderRadius: '8px', width: '100%', boxSizing: 'border-box', fontSize: '13px' }} />
                </div>
              )}

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--text-main)', cursor: 'pointer', marginBottom: newStoreData.showAddress ? '10px' : '0', fontWeight: 'bold' }}><input type="checkbox" checked={newStoreData.showAddress} onChange={async (e) => { const checked = e.target.checked; let text = newStoreData.addressText; if (checked && !text && newStoreData.lng) text = await fetchAddressFromCoords(newStoreData.lng, newStoreData.lat); setNewStoreData({...newStoreData, showAddress: checked, addressText: text}); }} /> Show Exact Street Address</label>
              {newStoreData.showAddress && (
                <div style={{ marginTop: '8px' }}>
                  <input type="text" placeholder="Auto-detects when you drop a pin" value={newStoreData.addressText} onChange={(e) => setNewStoreData({...newStoreData, addressText: e.target.value})} style={{ padding: '10px', border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-color)', color: 'var(--text-main)', borderRadius: '8px', width: '100%', boxSizing: 'border-box', fontSize: '13px' }} />
                </div>
              )}
            </div>

            {/* Clickwrap Agreement Checkbox */}
            <div style={{ marginTop: '6px', marginBottom: '4px', display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
              <input 
                type="checkbox" 
                id="tos-agree"
                checked={agreedToTos} 
                onChange={(e) => setAgreedToTos(e.target.checked)} 
                style={{ marginTop: '3px', cursor: 'pointer' }}
              />
              <label htmlFor="tos-agree" style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: '1.4' }}>
                I have read and agree to the LocalLook <a href="/terms" target="_blank" style={{ color: 'var(--brand-primary)', textDecoration: 'underline' }}>Terms of Service</a> and <a href="/privacy" target="_blank" style={{ color: 'var(--brand-primary)', textDecoration: 'underline' }}>Privacy Policy</a>.
              </label>
            </div>

            <button 
              type="submit" 
              disabled={isLoading || !agreedToTos} 
              style={{ 
                padding: '13px', 
                backgroundColor: agreedToTos ? 'var(--brand-primary)' : 'var(--border-color)', 
                color: agreedToTos ? '#FFFFFF' : 'var(--text-muted)', 
                border: 'none', 
                borderRadius: '10px', 
                fontWeight: 'bold', 
                cursor: isLoading || !agreedToTos ? 'not-allowed' : 'pointer', 
                transition: 'background-color 0.2s', 
                fontSize: '14px' 
              }}
            >
              {isLoading ? 'Creating Store...' : 'Confirm Store Location'}
            </button>
          </form>
        </div>

        {/* RIGHT PANEL (MAP CARD) */}
        <div style={{ flex: '1 1 400px', display: 'flex', flexDirection: 'column', height: '100%' }}>
          
          <div style={{ padding: '12px 16px', backgroundColor: 'var(--surface-color)', borderRadius: '16px 16px 0 0', border: '1px solid var(--border-color)', borderBottom: 'none' }}>
            <h3 style={{ margin: '0 0 12px 0', fontSize: '14px', color: 'var(--text-main)', fontWeight: '800' }}>Drop a Pin Location</h3>
            
            <div style={{ display: 'flex', gap: '8px' }}>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={labelStyle}>Latitude</label>
                <input 
                  type="number" 
                  step="any" 
                  placeholder="e.g. 12.3985" 
                  value={newStoreData.lat} 
                  onChange={(e) => handleCoordChange('lat', e.target.value)} 
                  style={{...inputStyle, fontSize: '12px', padding: '6px 8px'}} 
                />
              </div>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <label style={labelStyle}>Longitude</label>
                <input 
                  type="number" 
                  step="any" 
                  placeholder="e.g. 121.9823" 
                  value={newStoreData.lng} 
                  onChange={(e) => handleCoordChange('lng', e.target.value)} 
                  style={{...inputStyle, fontSize: '12px', padding: '6px 8px'}} 
                />
              </div>
            </div>
          </div>

          <div style={{ flexGrow: 1, position: 'relative', minHeight: '350px', borderRadius: '0 0 16px 16px', overflow: 'hidden', border: '1px solid var(--border-color)' }}>
            <div ref={mapContainer} style={{ position: 'absolute', inset: 0 }} />
            
            <div style={{ position: 'absolute', bottom: '16px', right: '16px', zIndex: 10 }}>
               <button 
                 type="button"
                 title="Locate Me"
                 disabled={isLocatingMerchant}
                 onClick={handleLocateMerchant} 
                 style={{
                   width: '40px',
                   height: '40px',
                   backgroundColor: 'var(--surface-color)',
                   borderRadius: '50%',
                   display: 'flex',
                   justifyContent: 'center',
                   alignItems: 'center',
                   border: '1px solid var(--border-color)',
                   boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
                   cursor: isLocatingMerchant ? 'wait' : 'pointer',
                   opacity: isLocatingMerchant ? 0.7 : 1
                 }}
               >
                 <MdOutlineNearMe size={20} color="var(--brand-primary)" style={{ transform: 'translate(-1px, 1px)' }} />
               </button>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}