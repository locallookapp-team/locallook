import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { supabase } from '../supabaseClient'; 
import { useShoppingList } from '../context/ShoppingListContext';
import { CATEGORY_COLORS } from '../components/MapMarkers';
import { 
  MdArrowBack, MdLocationOn, MdPhone, MdEmail, MdLanguage, 
  MdStar, MdStarBorder, MdAccessTime, MdSend, MdImage, 
  MdClose, MdMoreVert, MdChevronLeft, MdChevronRight, MdExpandMore,
  MdFlag, MdStorefront, MdStore, MdRestaurantMenu, MdVisibility, MdShare, MdSearch,
  MdPersonAdd, MdCheck, MdPeople
} from 'react-icons/md';
import { VscThumbsup, VscThumbsupFilled } from 'react-icons/vsc';

const API_BASE_URL = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_URL) 
  ? import.meta.env.VITE_API_URL 
  : 'https://locallook-api.onrender.com';


const timeAgo = (dateString) => {
  const date = new Date(dateString);
  const now = new Date();
  const seconds = Math.round((now - date) / 1000);
  const minutes = Math.round(seconds / 60);
  const hours = Math.round(minutes / 60);
  const days = Math.round(hours / 24);
  const months = Math.round(days / 30);
  const years = Math.round(days / 365);

  if (seconds < 60) return 'Just now';
  if (minutes < 60) return `${minutes} min${minutes === 1 ? '' : 's'} ago`;
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;
  return `${years} year${years === 1 ? '' : 's'} ago`;
};

const Avatar = ({ src, name, size, color }) => {
  const [error, setError] = useState(false);

  useEffect(() => {
    setError(false);
  }, [src]);
  
  if (!src || error) {
    return (
      <div style={{ width: '100%', height: '100%', backgroundColor: 'var(--surface-color)', display: 'flex', justifyContent: 'center', alignItems: 'center', fontWeight: '900', color: color || 'var(--brand-primary)', fontSize: `${parseInt(size)/2.5}px` }}>
        {(name || 'U').charAt(0).toUpperCase()}
      </div>
    );
  }
  
  return (
    <img src={src} alt="avatar" referrerPolicy="no-referrer" onError={() => setError(true)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  );
};

export default function StoreProfilePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [highlightedItemId, setHighlightedItemId] = useState(null);
  

  const { addToList } = useShoppingList();
  
  const reviewFormRef = useRef(null);
  
  const [session, setSession] = useState(null);
  const [store, setStore] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const [isFollowing, setIsFollowing] = useState(false);
  const [followerCount, setFollowerCount] = useState(0);
  const [isTogglingFollow, setIsTogglingFollow] = useState(false);

  const [reviews, setReviews] = useState([]);
  const [visibleCount, setVisibleCount] = useState(5);
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState('');
  const [filterRating, setFilterRating] = useState('All'); 
  
  const [animatingLikeId, setAnimatingLikeId] = useState(null);
  
  const [reviewPhotos, setReviewPhotos] = useState([]); 
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [editingReviewId, setEditingReviewId] = useState(null);
  const [activeMenuId, setActiveMenuId] = useState(null);

  const [reportModal, setReportModal] = useState({ isOpen: false, reviewId: null });
  const [reportReason, setReportReason] = useState('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);

  const [lightbox, setLightbox] = useState({ isOpen: false, images: [], currentIndex: 0 });
  
  const [activeCategory, setActiveCategory] = useState('');
  // 🚀 NEW: Customer Item Selection Modal States
  const [activeItemModal, setActiveItemModal] = useState(null);
  const [itemSelections, setItemSelections] = useState({});
  const [itemQuantity, setItemQuantity] = useState(1);

  const [toast, setToast] = useState(null);

  const handleOpenItem = (item) => {
    setActiveItemModal(item);
    setItemQuantity(1);
    
    // Parse options and auto-select the first choice of each group by default
    let parsedOptions = [];
    try {
      parsedOptions = typeof item.options === 'string' ? JSON.parse(item.options) : item.options;
    } catch(e) {}
    
    const initialSelections = {};
    if (Array.isArray(parsedOptions)) {
      parsedOptions.forEach(group => {
        if (group.choices && group.choices.length > 0) {
          initialSelections[group.name] = group.choices[0]; // Store the whole choice object
        }
      });
    }
    setItemSelections(initialSelections);
  };

  // 🚀 FIXED: Absolute Pricing Calculation
  const calculateItemTotal = () => {
    if (!activeItemModal) return 0;
    
    let unitPrice = parseFloat(activeItemModal.price);
    let hasVariantPrice = false;
    let maxVariantPrice = 0;
    
    // If multiple options have a price (e.g. Size and Add-on), we take the highest absolute price for the item base
    Object.values(itemSelections).forEach(choice => {
      if (choice && choice.priceDiff && !isNaN(parseFloat(choice.priceDiff))) {
        hasVariantPrice = true;
        const price = parseFloat(choice.priceDiff);
        if (price > maxVariantPrice) maxVariantPrice = price;
      }
    });
    
    if (hasVariantPrice) unitPrice = maxVariantPrice;
    
    return unitPrice * itemQuantity;
  };

  // 🚀 NEW: Search and Hours Modal States
  const [searchQuery, setSearchQuery] = useState('');
  const [showHoursModal, setShowHoursModal] = useState(false);

  // 🚀 NEW: Native Web Share API
  const handleShare = async () => {
    const shareData = {
      title: store.store_name,
      text: `Check out ${store.store_name} on LocalLook!`,
      url: window.location.href,
    };
    if (navigator.share) {
      try { await navigator.share(shareData); } catch (err) { console.log('Share canceled'); }
    } else {
      navigator.clipboard.writeText(window.location.href);
      alert('Store link copied to clipboard!');
    }
  };

  // Helper to format 24h to 12h AM/PM
  const formatTime = (timeStr) => {
    if (!timeStr) return '';
    const [h, m] = timeStr.split(':');
    const hour = parseInt(h);
    const ampm = hour >= 12 ? 'PM' : 'AM';
    return `${hour % 12 || 12}:${m} ${ampm}`;
  };
  const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setSession(session));

    const fetchStoreData = async () => {
      try {
        const storeRes = await fetch(`${API_BASE_URL}/api/stores/${id}`);
        if (!storeRes.ok) throw new Error("Store not found");
        const storeData = await storeRes.json();
        setStore(storeData);

        const itemsRes = await fetch(`${API_BASE_URL}/api/stores/${id}/items`);
        if (itemsRes.ok) setItems(await itemsRes.json());

        await fetchReviews();
      } catch (err) {
        console.error("Error fetching store:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchStoreData();
  }, [id]);

  useEffect(() => {
    const fetchFollowStatus = async () => {
      const { count } = await supabase
        .from('store_followers')
        .select('*', { count: 'exact', head: true })
        .eq('store_id', id);

      setFollowerCount(count || 0);

      if (session?.user?.id) {
        const { data } = await supabase
          .from('store_followers')
          .select('id')
          .eq('store_id', id)
          .eq('user_id', session.user.id)
          .maybeSingle();

        setIsFollowing(!!data);
      } else {
        setIsFollowing(false);
      }
    };

    fetchFollowStatus();
  }, [id, session]);

  const handleToggleFollow = async () => {
    if (!session) return navigate('/login');
    if (isTogglingFollow) return;

    setIsTogglingFollow(true);
    const nextState = !isFollowing;

    // Optimistic UI update
    setIsFollowing(nextState);
    setFollowerCount(prev => Math.max(0, prev + (nextState ? 1 : -1)));

    try {
      if (nextState) {
        const { error } = await supabase
          .from('store_followers')
          .insert([{ store_id: id, user_id: session.user.id }]);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('store_followers')
          .delete()
          .match({ store_id: id, user_id: session.user.id });
        if (error) throw error;
      }
    } catch (err) {
      console.error('Error toggling follow:', err);
      // Revert on failure
      setIsFollowing(!nextState);
      setFollowerCount(prev => Math.max(0, prev + (nextState ? -1 : 1)));
    } finally {
      setIsTogglingFollow(false);
    }
  };

  const fetchReviews = async () => {
    const { data, error } = await supabase
      .from('reviews')
      .select('id, rating, comment, photo_urls, created_at, user_id, reviewer_name, reviewer_avatar, owner_reply, owner_reply_created_at, review_likes ( user_id )')
      .eq('store_id', id)
      .order('created_at', { ascending: false });

    if (!error && data) {
      setReviews(data);
      setVisibleCount(data.length <= 10 ? data.length : 5);
    }
  };

  const toggleLike = async (reviewId, isCurrentlyLiked) => {
    if (!session) {
      navigate('/login');
      return;
    }

    const userId = session.user.id;

    if (!isCurrentlyLiked) {
      setAnimatingLikeId(reviewId);
      setTimeout(() => setAnimatingLikeId(null), 300);
    }

    setReviews(prevReviews => prevReviews.map(review => {
      if (review.id === reviewId) {
        const newLikes = isCurrentlyLiked 
          ? (review.review_likes || []).filter(like => like.user_id !== userId) 
          : [...(review.review_likes || []), { user_id: userId }]; 
        return { ...review, review_likes: newLikes };
      }
      return review;
    }));

    try {
      if (isCurrentlyLiked) {
        await supabase.from('review_likes').delete().match({ review_id: reviewId, user_id: userId });
      } else {
        await supabase.from('review_likes').insert([{ review_id: reviewId, user_id: userId }]);
      }
    } catch (err) {
      console.error("Error toggling like:", err);
      fetchReviews();
    }
  };

  const handlePhotoSelect = (e) => {
    const files = Array.from(e.target.files);
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    const maxSize = 5 * 1024 * 1024; // 5MB

    const validFiles = files.filter(file => {
      if (!allowedTypes.includes(file.type)) {
        alert(`"${file.name}" is not supported. Please use JPG, PNG, or WebP.`);
        return false;
      }
      if (file.size > maxSize) {
        alert(`"${file.name}" is too large. Max file size is 5MB.`);
        return false;
      }
      return true;
    });

    if (validFiles.length + reviewPhotos.length > 4) {
      e.target.value = '';
      return alert("You can only attach a maximum of 4 photos per review.");
    }
    setReviewPhotos(prev => [...prev, ...validFiles]);
    e.target.value = '';
  };

  const removePhoto = (index) => {
    setReviewPhotos(prev => prev.filter((_, i) => i !== index));
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!session) return navigate('/login');
    if (rating === 0) return alert("Please select a star rating.");

    setIsSubmittingReview(true);
    try {
      let finalPhotoUrls = [];
      const existingUrls = reviewPhotos.filter(item => typeof item === 'string');
      const newFiles = reviewPhotos.filter(item => typeof item !== 'string');

      finalPhotoUrls = [...existingUrls];

      if (newFiles.length > 0) {
        for (const file of newFiles) {
          const fileExt = file.name.split('.').pop();
          const fileName = `${session.user.id}/${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`;
          const { error: uploadError } = await supabase.storage.from('review-photos').upload(fileName, file);
          if (uploadError) throw uploadError;
          const { data: { publicUrl } } = supabase.storage.from('review-photos').getPublicUrl(fileName);
          finalPhotoUrls.push(publicUrl);
        }
      }

      const fallbackName = session.user.email?.split('@')[0] || 'LocalLook User';
      const displayName = session.user.user_metadata?.full_name || fallbackName;

      const userAvatar =
        session.user.user_metadata?.custom_avatar_url ||
        session.user.user_metadata?.avatar_url ||
        session.user.user_metadata?.picture ||
        null;

      if (editingReviewId) {
        const { error } = await supabase.from('reviews')
          .update({ rating, comment: comment.trim() || null, photo_urls: finalPhotoUrls, reviewer_avatar: userAvatar })
          .eq('id', editingReviewId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('reviews').insert([{
          store_id: id,
          user_id: session.user.id,
          reviewer_name: displayName,
          reviewer_avatar: userAvatar,
          rating: rating,
          comment: comment.trim() || null,
          photo_urls: finalPhotoUrls
        }]);
        if (error) throw error;
      }

      setRating(0); setComment(''); setReviewPhotos([]); setEditingReviewId(null);
      await fetchReviews(); 
    } catch (err) {
      alert("Failed to submit review: " + err.message);
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const handleAction = async (action, review) => {
    setActiveMenuId(null);
    if (action === 'report') {
      if (!session) return navigate('/login');
      setReportModal({ isOpen: true, reviewId: review.id });
      setReportReason('');
    } else if (action === 'delete') {
      if (!window.confirm("Are you sure you want to delete this review?")) return;
      const { error } = await supabase.from('reviews').delete().eq('id', review.id);
      if (!error) fetchReviews();
    }
  };

  const submitReport = async () => {
    if (!reportReason) return alert("Please select a reason for reporting.");
    setIsSubmittingReport(true);

    try {
      const { error } = await supabase.from('reported_reviews').insert([{ review_id: reportModal.reviewId, reporter_id: session.user.id, reason: reportReason }]);
      if (error && error.code === '23505') alert("You have already reported this review.");
      else if (error) throw error;
      else alert("Report submitted successfully. Our team will review this shortly.");
      setReportModal({ isOpen: false, reviewId: null });
    } catch (err) { alert("Failed to submit report: " + err.message); } finally { setIsSubmittingReport(false); }
  };

  const getScrollableAncestor = (el) => {
    let current = el?.parentElement;
    while (current) {
      const { overflowY } = window.getComputedStyle(current);
      if ((overflowY === 'auto' || overflowY === 'scroll') && current.scrollHeight > current.clientHeight) {
        return current;
      }
      current = current.parentElement;
    }
    return null;
  };

  const scrollToSection = (elementId) => {
    const el = document.getElementById(elementId);
    if (!el) return;

    const scrollParent = getScrollableAncestor(el);
    if (scrollParent) {
      const containerTop = scrollParent.getBoundingClientRect().top;
      const elTop = el.getBoundingClientRect().top;
      const scrollPos = scrollParent.scrollTop + (elTop - containerTop) - 120;
      scrollParent.scrollTo({ top: scrollPos, behavior: 'smooth' });
    } else {
      const y = window.scrollY + el.getBoundingClientRect().top - 120;
      window.scrollTo({ top: y, behavior: 'smooth' });
    }
  };

  const openLightbox = (images, index) => setLightbox({ isOpen: true, images, currentIndex: index });
  const closeLightbox = () => setLightbox({ isOpen: false, images: [], currentIndex: 0 });
  const nextImage = (e) => { e.stopPropagation(); setLightbox(prev => ({ ...prev, currentIndex: (prev.currentIndex + 1) % prev.images.length })); };
  const prevImage = (e) => { e.stopPropagation(); setLightbox(prev => ({ ...prev, currentIndex: (prev.currentIndex - 1 + prev.images.length) % prev.images.length })); };

  const theme = store?.theme_settings || {};
  const brandColor = theme.primaryColor || '#2563EB';

  const savedItemOrder = Array.isArray(theme.itemOrder) ? theme.itemOrder.map(String) : [];

  const filteredItems = items
    .filter(item =>
      item.item_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.description?.toLowerCase().includes(searchQuery.toLowerCase())
    )
    .sort((a, b) => {
      const idxA = savedItemOrder.indexOf(String(a.id));
      const idxB = savedItemOrder.indexOf(String(b.id));
      if (idxA === -1 && idxB === -1) return 0;
      if (idxA === -1) return 1;
      if (idxB === -1) return -1;
      return idxA - idxB;
    });
  

  // ⬇️ PASTE getItemDisplayPrice AND renderOptionsSummary HERE (replacing old renderOptionsSummary) ⬇️
  const getItemDisplayPrice = (item) => {
    const basePrice = parseFloat(item.price) || 0;
    try {
      const opts = typeof item.options === 'string' ? JSON.parse(item.options) : item.options;
      if (Array.isArray(opts)) {
        const variantPrices = opts.flatMap(group =>
          (group.choices || [])
            .map(choice => parseFloat(choice.priceDiff))
            .filter(val => !Number.isNaN(val) && val > 0)
        );
        if (variantPrices.length > 0) {
          const minPrice = Math.min(...variantPrices);
          return `from ₱${minPrice.toFixed(2)}`;
        }
      }
    } catch (e) {
      // Fallback to base price
    }
    return `₱${basePrice.toFixed(2)}`;
  };

  const renderOptionsSummary = (optionsString) => {
    if (!optionsString) return null;
    try {
      const opts = typeof optionsString === 'string' ? JSON.parse(optionsString) : optionsString;
      if (!Array.isArray(opts) || opts.length === 0) return null;
      return (
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
          {opts.map((opt, i) => (
            <span
              key={i}
              style={{
                fontSize: '11px',
                color: brandColor,
                fontWeight: '700',
                backgroundColor: 'var(--surface-hover)',
                padding: '3px 8px',
                borderRadius: '6px',
                border: `1px solid ${brandColor}30`
              }}
            >
              {opt.name}: {opt.choices?.length || 0} Options
            </span>
          ))}
        </div>
      );
    } catch (e) {
      return (
        <div
          style={{
            marginTop: '8px',
            fontSize: '11px',
            color: brandColor,
            fontWeight: '700',
            backgroundColor: 'var(--surface-hover)',
            padding: '3px 8px',
            borderRadius: '6px',
            display: 'inline-block'
          }}
        >
          {optionsString}
        </div>
      );
    }
  };
  // ⬆️ END OF SPOT 1 ⬆️


  const groupedItems = filteredItems.reduce((groups, item) => {
    const category = item.item_category || 'Uncategorized';
    if (!groups[category]) groups[category] = [];
    groups[category].push(item);
    return groups;
  }, {});

  const savedOrder = Array.isArray(theme.categoryOrder) ? theme.categoryOrder : [];
  const uniqueCats = Object.keys(groupedItems);

  const activeCategories = [
    ...savedOrder.filter(c => uniqueCats.includes(c)),
    ...uniqueCats.filter(c => !savedOrder.includes(c) && c !== 'Uncategorized'),
    ...(uniqueCats.includes('Uncategorized') && !savedOrder.includes('Uncategorized') ? ['Uncategorized'] : [])
  ];

  const scrolledItemRef = useRef(null);

  useEffect(() => {
    const targetId =
      location.state?.targetItemId ||
      new URLSearchParams(location.search).get('item');

    if (!targetId || items.length === 0 || activeCategories.length === 0) return;
    if (scrolledItemRef.current === String(targetId)) return;

    const matchedItem = items.find(i => String(i.id) === String(targetId));
    const targetCategory =
      location.state?.targetSection ||
      matchedItem?.item_category ||
      'Uncategorized';

    if (activeCategories.includes(targetCategory)) {
      setActiveCategory(targetCategory);
    }

    let cancelled = false;
    let attempts = 0;

    const tryScrollToItem = () => {
      if (cancelled) return;
      const itemEl = document.querySelector(`[data-item-id="${String(targetId)}"]`);

      if (!itemEl) {
        if (attempts < 10) {
          attempts += 1;
          setTimeout(tryScrollToItem, 100);
        }
        return;
      }

      scrolledItemRef.current = String(targetId);

      const scrollParent = getScrollableAncestor(itemEl);
      if (scrollParent) {
        const containerTop = scrollParent.getBoundingClientRect().top;
        const elTop = itemEl.getBoundingClientRect().top;
        const scrollPos = scrollParent.scrollTop + (elTop - containerTop) - 140;
        scrollParent.scrollTo({ top: scrollPos, behavior: 'smooth' });
      } else {
        const y = window.scrollY + itemEl.getBoundingClientRect().top - 140;
        window.scrollTo({ top: y, behavior: 'smooth' });
      }

      if (activeCategories.includes(targetCategory)) {
        setActiveCategory(targetCategory);
      }

      setHighlightedItemId(String(targetId));
      setTimeout(() => setHighlightedItemId(null), 2500);
    };

    const rafId = requestAnimationFrame(() => {
      setTimeout(tryScrollToItem, 80);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [location.state, location.search, items, activeCategories.join(',')]);


  useEffect(() => {
    const hasTargetItem = Boolean(
      location.state?.targetItemId || new URLSearchParams(location.search).get('item')
    );
    if (!hasTargetItem && activeCategories.length > 0 && !activeCategory) {
      setActiveCategory(activeCategories[0]);
    }
  }, [activeCategories.join(','), activeCategory, location.state, location.search]);

  const handleScroll = (e) => {
    let currentActive = activeCategories.length > 0 ? activeCategories[0] : '';
    let minDistance = Infinity;

    activeCategories.forEach(cat => {
      const el = document.getElementById(`category-${cat}`);
      if (el) {
        const rect = el.getBoundingClientRect();
        const distance = Math.abs(rect.top - 120); 
        if (distance < minDistance) {
          minDistance = distance;
          currentActive = cat;
        }
      }
    });

    if (currentActive && currentActive !== activeCategory) {
      setActiveCategory(currentActive);
    }
  };

  if (loading) return <div style={{ display: 'flex', height: '100vh', justifyContent: 'center', alignItems: 'center', backgroundColor: 'var(--bg-color)' }}>Loading...</div>;
  if (!store) return <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', justifyContent: 'center', alignItems: 'center', backgroundColor: 'var(--bg-color)', color: 'var(--text-main)' }}><h2>Store not found</h2></div>;

  const totalReviews = reviews.length;
  const averageRating = totalReviews > 0 ? (reviews.reduce((a, c) => a + c.rating, 0) / totalReviews).toFixed(1) : '0.0';
  const distribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  reviews.forEach(r => distribution[r.rating]++);
  const filteredReviews = filterRating === 'All' ? reviews : reviews.filter(r => Math.round(r.rating) === filterRating);
  const displayedReviews = filteredReviews.slice(0, visibleCount);

  return (
    <div className="scroll-container" onScroll={handleScroll} style={{ height: '100%', overflowY: 'auto', width: '100%', backgroundColor: 'var(--bg-color)', fontFamily: 'var(--font-main)' }}>
      
      <style>{`
        /* 🚀 UNIFIED RESPONSIVE HEADER STYLES */
        .store-header-wrapper { padding: 20px; }
        .cover-header { height: 320px; border-radius: 24px; }
        .header-text-container { padding-left: 220px !important; }
        .header-title { font-size: 36px; }
        .header-logo { left: 40px; bottom: -40px; width: 150px; height: 150px; }
        .header-details-container { padding-left: 220px !important; }

        @media (max-width: 768px) {
          .store-header-wrapper { padding: 0px; }
          .cover-header { height: 260px; border-radius: 0px; }
          .header-text-container { padding-left: 140px !important; padding-bottom: 20px !important; }
          .header-title { font-size: 24px; }
          .header-logo { left: 20px; bottom: -30px; width: 100px; height: 100px; }
          .header-details-container { padding-left: 20px !important; padding-top: 40px !important; }
        }

        /* STRICT CSS ISOLATION BETWEEN DESKTOP AND MOBILE */
        .desktop-ui { display: block; }
        .mobile-ui-block { display: none; }
        .mobile-ui-flex { display: none; }
        .shared-container { padding: 40px 20px; }

        @media (max-width: 768px) {
          .desktop-ui { display: none !important; }
          .mobile-ui-block { display: block !important; }
          .mobile-ui-flex { display: flex !important; }
          .shared-container { padding: 24px 16px; }
        }

        .custom-scrollbar::-webkit-scrollbar { display: none; }
      `}</style>

      {showHoursModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 999999, backgroundColor: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(2px)', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '20px' }}>
          <div style={{ backgroundColor: 'var(--surface-color)', padding: '30px', borderRadius: '24px', width: '100%', maxWidth: '350px', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ margin: 0, fontSize: '20px', fontWeight: '900', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}><MdAccessTime color={brandColor} /> Operating Hours</h3>
              <button onClick={() => setShowHoursModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><MdClose size={24} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {(() => {
                // 🚀 FIXED: Hide the hours if the merchant turned the scheduler off
                if (!store.auto_schedule_enabled || store.auto_schedule_enabled === 'false') {
                  return <p style={{ color: 'var(--text-muted)', fontSize: '14px', textAlign: 'center', fontStyle: 'italic', padding: '10px 0' }}>Hours not provided by merchant.</p>;
                }

                let parsedHours = store.operating_hours;
                if (typeof parsedHours === 'string') {
                  try { parsedHours = JSON.parse(parsedHours); } catch (e) { parsedHours = null; }
                }

                if (!parsedHours || Object.keys(parsedHours).length === 0) {
                  return <p style={{ color: 'var(--text-muted)', fontSize: '14px', textAlign: 'center', fontStyle: 'italic', padding: '10px 0' }}>Hours not provided by merchant.</p>;
                }

                return DAYS_OF_WEEK.map(day => {
                  const dayData = parsedHours[day];
                  return (
                    <div key={day} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '8px', borderBottom: '1px solid var(--surface-hover)' }}>
                      <span style={{ textTransform: 'capitalize', fontWeight: '700', fontSize: '14px', color: 'var(--text-main)' }}>{day}</span>
                      <span style={{ fontSize: '14px', fontWeight: '600', color: dayData?.isOpen ? 'var(--text-muted)' : '#EF4444' }}>
                        {dayData?.isOpen && dayData?.open && dayData?.close ? `${formatTime(dayData.open)} - ${formatTime(dayData.close)}` : 'Closed'}
                      </span>
                    </div>
                  );
                });
              })()}
            </div>
            <button onClick={() => setShowHoursModal(false)} style={{ width: '100%', padding: '12px', marginTop: '24px', backgroundColor: 'var(--surface-hover)', color: 'var(--text-main)', border: 'none', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer' }}>Close</button>
          </div>
        </div>
      )}

      {/* --- MODALS (Shared) --- */}
      {reportModal.isOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 999999, backgroundColor: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(2px)', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '20px' }}>
          <div style={{ backgroundColor: 'var(--surface-color)', padding: '30px', borderRadius: '24px', width: '100%', maxWidth: '400px', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ margin: 0, fontSize: '20px', fontWeight: '900', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px' }}><MdFlag color="#EF4444" /> Report Review</h3>
              <button onClick={() => setReportModal({ isOpen: false, reviewId: null })} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><MdClose size={24} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '24px' }}>
              {[ "Spam or fake review", "Inappropriate or offensive language", "Hate speech or harassment", "Contains personal or private information", "Irrelevant to this business"].map(option => (
                <label key={option} style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '14px', color: 'var(--text-main)', cursor: 'pointer' }}>
                  <input type="radio" name="reportReason" value={option} checked={reportReason === option} onChange={(e) => setReportReason(e.target.value)} style={{ accentColor: brandColor, width: '16px', height: '16px' }} />
                  {option}
                </label>
              ))}
            </div>
            <div style={{ display: 'flex', gap: '12px' }}>
              <button onClick={() => setReportModal({ isOpen: false, reviewId: null })} style={{ flex: 1, padding: '12px', backgroundColor: 'var(--surface-hover)', color: 'var(--text-main)', border: 'none', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer' }}>Cancel</button>
              <button onClick={submitReport} disabled={!reportReason || isSubmittingReport} style={{ flex: 1, padding: '12px', backgroundColor: '#EF4444', color: 'white', border: 'none', borderRadius: '12px', fontWeight: 'bold', cursor: (!reportReason || isSubmittingReport) ? 'not-allowed' : 'pointer', opacity: (!reportReason || isSubmittingReport) ? 0.6 : 1 }}>{isSubmittingReport ? 'Submitting...' : 'Submit Report'}</button>
            </div>
          </div>
        </div>
      )}

      {lightbox.isOpen && (
        <div onClick={closeLightbox} style={{ position: 'fixed', inset: 0, zIndex: 999999, backgroundColor: 'rgba(0,0,0,0.9)', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <button onClick={closeLightbox} style={{ position: 'absolute', top: '20px', right: '20px', background: 'none', border: 'none', color: 'white', cursor: 'pointer' }}><MdClose size={32} /></button>
          {lightbox.images.length > 1 && <button onClick={prevImage} style={{ position: 'absolute', left: '20px', background: 'rgba(255,255,255,0.2)', border: 'none', borderRadius: '50%', color: 'white', padding: '10px', cursor: 'pointer' }}><MdChevronLeft size={32} /></button>}
          <img src={lightbox.images[lightbox.currentIndex]} alt="Review Attachment" style={{ maxWidth: '90%', maxHeight: '90vh', objectFit: 'contain', borderRadius: '8px' }} />
          {lightbox.images.length > 1 && <button onClick={nextImage} style={{ position: 'absolute', right: '20px', background: 'rgba(255,255,255,0.2)', border: 'none', borderRadius: '50%', color: 'white', padding: '10px', cursor: 'pointer' }}><MdChevronRight size={32} /></button>}
        </div>
      )}


      {/* ========================================================= */}
      {/* 🚀 UNIFIED HEADER (Desktop & Mobile)                      */}
      {/* ========================================================= */}
      <div className="store-header-wrapper" style={{ maxWidth: '1000px', margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
        <div style={{ position: 'relative' }}>
          
          {/* Cover Photo */}
          {(() => {
            const fallbackColor = CATEGORY_COLORS[store.store_category] || '#1E293B';
            return (
              <div
                className="cover-header"
                style={{
                  width: '100%',
                  background: store.cover_image_url
                    ? `url(${store.cover_image_url}) center/cover no-repeat`
                    : `linear-gradient(135deg, ${fallbackColor} 0%, ${fallbackColor}CC 100%)`,
                  position: 'relative',
                  overflow: 'hidden',
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center'
                }}
              >
                {!store.cover_image_url && (
                  <MdStore size={84} color="rgba(255,255,255,0.4)" style={{ marginBottom: '36px' }} />
                )}
                <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(15,23,42,0.85) 0%, rgba(15,23,42,0.2) 30%, transparent 100%)' }} />
                
                <div className="header-text-container" style={{ position: 'absolute', bottom: '0', left: '0', right: '0', display: 'flex', alignItems: 'flex-end', padding: '24px' }}>
                  <div style={{ color: 'white', width: '100%' }}>
                    <h1 className="header-title" style={{ margin: '0 0 6px 0', fontWeight: '900', textShadow: '0 2px 4px rgba(0,0,0,0.5)', lineHeight: '1.1' }}>{store.store_name}</h1>
                    
                    <p style={{ margin: '0 0 10px 0', fontSize: '15px', color: '#E2E8F0', fontWeight: '600', textShadow: '0 1px 3px rgba(0,0,0,0.6)' }}>
                      {store.industry || store.store_category}
                    </p>
                    
                    <div style={{ display: 'flex', alignItems: 'center', gap: '15px', flexWrap: 'wrap', fontSize: '13px', fontWeight: '500', color: '#F8FAFC' }}>
                  {theme.showAddress && (
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px', textShadow: '0 1px 3px rgba(0,0,0,0.6)' }}>
                      <MdLocationOn size={16} /> {theme.addressText || 'Location not set'}
                    </span>
                  )}
                  <span style={{ display: 'flex', alignItems: 'center', gap: '4px', textShadow: '0 1px 3px rgba(0,0,0,0.6)' }}>
                    <MdStar size={16} color="#FFFFFF" /> {totalReviews > 0 ? `${averageRating} (${totalReviews} review${totalReviews === 1 ? '' : 's'})` : 'No reviews yet'}
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '4px', textShadow: '0 1px 3px rgba(0,0,0,0.6)' }}>
                    <MdPeople size={16} color="#FFFFFF" /> {followerCount} {followerCount === 1 ? 'follower' : 'followers'}
                  </span>
                </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 🚀 FIXED: Polished Logo Rendering with White Border and Soft Shadow */}
          <div className="header-logo" style={{ 
            position: 'absolute', 
            borderRadius: '50%', 
            backgroundColor: 'white', 
            border: '4px solid white', 
            zIndex: 30, 
            boxShadow: '0 8px 24px rgba(0,0,0,0.12), 0 2px 8px rgba(0,0,0,0.08)', 
            display: 'flex', 
            justifyContent: 'center', 
            alignItems: 'center', 
            overflow: 'hidden' 
          }}>
            {store.logo_url ? (
              <img src={store.logo_url} alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <MdStorefront size={40} color="var(--icon-color)" />
            )}
          </div>
        </div>

        {/* Details Section */}
        <div className="header-details-container" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '15px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
            

            <button
              onClick={handleToggleFollow}
              disabled={isTogglingFollow}
              style={{
                display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 14px',
                backgroundColor: isFollowing ? 'var(--surface-hover)' : brandColor,
                color: isFollowing ? 'var(--text-main)' : '#FFFFFF',
                border: isFollowing ? '1px solid var(--border-color)' : `1px solid ${brandColor}`,
                borderRadius: '20px', fontSize: '13px', fontWeight: '800', flexShrink: 0,
                cursor: isTogglingFollow ? 'not-allowed' : 'pointer', transition: 'all 0.2s'
              }}
            >
              {isFollowing ? <MdCheck size={16} /> : <MdPersonAdd size={16} />}
              {isFollowing ? 'Following' : 'Follow'}
            </button>

            {/* 🚀 FIXED: Button only clickable and shows arrow IF schedule is enabled */}
            <button 
              onClick={() => store.auto_schedule_enabled && setShowHoursModal(true)} 
              style={{ 
                display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 14px', 
                backgroundColor: store.is_open ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)', 
                color: store.is_open ? '#10B981' : '#EF4444', 
                borderRadius: '20px', fontSize: '13px', fontWeight: '800', flexShrink: 0, border: 'none', 
                cursor: store.auto_schedule_enabled ? 'pointer' : 'default', 
                outline: 'none', transition: 'transform 0.1s' 
              }} 
              onMouseDown={(e) => { if(store.auto_schedule_enabled) e.currentTarget.style.transform = 'scale(0.95)' }}
              onMouseUp={(e) => { if(store.auto_schedule_enabled) e.currentTarget.style.transform = 'scale(1)' }}
              onMouseLeave={(e) => { if(store.auto_schedule_enabled) e.currentTarget.style.transform = 'scale(1)' }}
            >
              <MdAccessTime size={16} /> 
              {store.is_open ? 'Open now' : 'Closed'} 
              {store.auto_schedule_enabled && <MdExpandMore size={16} />}
            </button>
            
            {theme.showPhone && store.phone && (
              <a href={`tel:${store.phone}`} style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 14px', backgroundColor: 'var(--surface-hover)', color: 'var(--text-main)', borderRadius: '20px', fontSize: '13px', fontWeight: '700', flexShrink: 0 }}><MdPhone size={16} color={brandColor} /> {store.phone}</a>
            )}
            
            {/* 🚀 FIXED: Showing actual Email and Website */}
            {theme.showEmail && store.email && (
              <a href={`mailto:${store.email}`} style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 14px', backgroundColor: 'var(--surface-hover)', color: 'var(--text-main)', borderRadius: '20px', fontSize: '13px', fontWeight: '700', flexShrink: 0 }}><MdEmail size={16} color={brandColor} /> {store.email}</a>
            )}
            
            {theme.showWebsite && store.website && (
              <a href={store.website} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 14px', backgroundColor: 'var(--surface-hover)', color: 'var(--text-main)', borderRadius: '20px', fontSize: '13px', fontWeight: '700', flexShrink: 0 }}><MdLanguage size={16} color={brandColor} /> {store.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}</a>
            )}
            
          </div>
          
          {store.description && (
            <p style={{ margin: '0', color: 'var(--text-main)', fontSize: '14px', lineHeight: '1.6', wordBreak: 'break-word', maxWidth: '800px' }}>
              {store.description}
            </p>
          )}
        </div>
      </div>

      {/* ========================================================= */}
      {/* 🚀 SHARED NAV BAR & SEARCH                                */}
      {/* ========================================================= */}
      {(items.length > 0 || totalReviews > 0) && (
        <div style={{ position: 'sticky', top: 0, backgroundColor: 'var(--bg-color)', zIndex: 50, borderTop: '1px solid var(--border-color)', borderBottom: '1px solid var(--border-color)' }}>
          
          {/* 🚀 FIXED: nav-padding on the parent wrapper aligns tabs and search perfectly */}
          <div className="nav-padding" style={{ maxWidth: '1000px', margin: '0 auto', width: '100%', boxSizing: 'border-box',   }}>
            
            <div className="custom-scrollbar" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', width: '100%', paddingTop: '12px', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 'max-content' }}>
                
                {activeCategories.map(category => (
                  <button
                    key={category}
                    onClick={() => {
                       setActiveCategory(category);
                       scrollToSection(`category-${category}`);
                    }}
                    style={{
                      padding: '8px 20px', borderRadius: '24px', flexShrink: 0,
                      backgroundColor: activeCategory === category ? brandColor : 'var(--surface-color)',
                      color: activeCategory === category ? '#FFFFFF' : 'var(--text-muted)',
                      border: activeCategory === category ? `1px solid ${brandColor}` : '1px solid var(--border-color)',
                      fontWeight: '800', fontSize: '13px', cursor: 'pointer', whiteSpace: 'nowrap', transition: 'all 0.2s',
                      boxShadow: activeCategory === category ? `0 4px 10px ${brandColor}40` : 'none'
                    }}
                  >
                    {category}
                  </button>
                ))}

                <div style={{ marginLeft: 'auto', paddingLeft: '20px', borderLeft: '1px solid var(--border-color)', display: 'flex', gap: '10px', flexShrink: 0 }}>
                  <button onClick={handleShare} style={{ padding: '8px 16px', borderRadius: '24px', backgroundColor: 'var(--surface-color)', color: 'var(--text-main)', border: '1px solid var(--border-color)', fontWeight: '800', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', transition: 'all 0.2s' }}>
                    <MdShare size={16} color={brandColor} /> Share
                  </button>
                  <button onClick={() => scrollToSection('reviews-section')} style={{ padding: '8px 20px', borderRadius: '24px', backgroundColor: 'var(--surface-color)', color: 'var(--text-main)', border: '1px solid var(--border-color)', fontWeight: '800', fontSize: '13px', cursor: 'pointer', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '6px', transition: 'all 0.2s' }}>
                    <MdStar size={16} color="#F59E0B" /> Reviews
                  </button>
                </div>
              </div>
            </div>
            
            {/* Mini Search Bar */}
            {items.length > 0 && (
              <div style={{ paddingBottom: '12px', width: '100%' }}>
                <div style={{ display: 'flex', alignItems: 'center', backgroundColor: 'var(--surface-hover)', borderRadius: '12px', padding: '10px 16px', border: '1px solid var(--border-color)' }}>
                  <MdSearch size={20} color="var(--text-muted)" />
                  <input 
                    type="text" 
                    placeholder="Search the menu..." 
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    style={{ border: 'none', background: 'transparent', outline: 'none', width: '100%', fontSize: '16px', marginLeft: '10px', color: 'var(--text-main)', fontWeight: '500' }}
                  />
                </div>
              </div>
            )}

          </div>
        </div>
      )}


      {/* ========================================================= */}
      {/* 🚀 ITEMS / MENU SECTION                                   */}
      {/* ========================================================= */}
      <div className="shared-container" style={{ maxWidth: '1000px', margin: '0 auto' }}>

        {/* ⬇️ PASTE THE NEW {items.length > 0 && ( ... )} BLOCK HERE ⬇️ */}
        {items.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '40px' }}>
            <style>{`
              .menu-horizontal-grid {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 14px;
              }
              @media (max-width: 768px) {
                .menu-horizontal-grid {
                  grid-template-columns: 1fr;
                  gap: 12px;
                }
              }
            `}</style>

            {activeCategories.map(category => (
              <div key={category} id={`category-${category}`}>
                <h3 style={{ margin: '0 0 16px 0', fontSize: '20px', color: 'var(--text-main)', fontWeight: '900', display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '4px', height: '20px', backgroundColor: brandColor, borderRadius: '4px' }} />
                  {category}
                </h3>

                <div className="menu-horizontal-grid">
                  {groupedItems[category].map(item => {
                    const isHighlighted = String(highlightedItemId) === String(item.id);
                    return (
                      <div
                        data-item-id={item.id}
                        onClick={() => handleOpenItem(item)}
                        key={item.id}
                        style={{
                          backgroundColor: 'var(--surface-color)',
                          borderRadius: '14px',
                          padding: '14px',
                          border: isHighlighted ? `2px solid ${brandColor}` : '1px solid var(--border-color)',
                          boxShadow: isHighlighted ? `0 0 0 4px ${brandColor}25` : 'none',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '14px',
                          minWidth: 0,
                          transition: 'box-shadow 0.2s, transform 0.2s, border-color 0.2s',
                          cursor: 'pointer'
                        }}
                        onMouseOver={e => {
                          e.currentTarget.style.transform = 'translateY(-2px)';
                          e.currentTarget.style.boxShadow = '0 8px 20px rgba(0,0,0,0.08)';
                        }}
                        onMouseOut={e => {
                          e.currentTarget.style.transform = 'none';
                          e.currentTarget.style.boxShadow = isHighlighted ? `0 0 0 4px ${brandColor}25` : 'none';
                        }}
                      >
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <h4
                            style={{
                              margin: '0 0 4px 0',
                              fontSize: '15px',
                              fontWeight: '800',
                              color: 'var(--text-main)',
                              lineHeight: '1.3',
                              display: '-webkit-box',
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                              overflowWrap: 'anywhere'
                            }}
                          >
                            {item.item_name}
                          </h4>

                          <div style={{ fontSize: '13.5px', fontWeight: '800', color: 'var(--text-main)' }}>
                            {getItemDisplayPrice(item)}
                          </div>

                          {item.description && (
                            <p
                              style={{
                                margin: '6px 0 0 0',
                                fontSize: '12.5px',
                                color: 'var(--text-muted)',
                                lineHeight: '1.4',
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                                overflowWrap: 'anywhere'
                              }}
                            >
                              {item.description}
                            </p>
                          )}

                          {renderOptionsSummary(item.options)}
                        </div>

                        {item.image_url && (
                          <div
                            style={{
                              width: '92px',
                              height: '92px',
                              borderRadius: '12px',
                              backgroundImage: `url(${item.image_url})`,
                              backgroundSize: 'cover',
                              backgroundPosition: 'center',
                              flexShrink: 0,
                              backgroundColor: 'var(--surface-hover)',
                              border: '1px solid var(--border-color)'
                            }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
        {/* ⬆️ END OF SPOT 2 ⬆️ */}

        {/* 🚀 NEW: Customer Variant Modal (Two-Column Desktop / Stacked Mobile) */}
      {activeItemModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, backgroundColor: 'rgba(0,0,0,0.6)', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '20px' }} onClick={() => setActiveItemModal(null)}>
          
          <style>{`
            .desktop-modal-flex { display: flex; flex-direction: column; }
            .modal-image-container { width: 100%; aspect-ratio: 1 / 1; border-bottom: 1px solid var(--border-color); }
            .modal-content-container { flex: 1; display: flex; flex-direction: column; overflow: hidden; }
            .modal-scroll-area { padding: 24px; overflow-y: auto; flex-grow: 1; }
            .modal-wrapper { width: 100%; max-width: 450px; max-height: 90vh; }
            .nav-padding { padding: 0 20px; } @media (max-width: 768px) { .nav-padding { padding: 0 16px; } }
            
            @media (min-width: 768px) {
              .modal-wrapper { max-width: 850px; max-height: 80vh; }
              .desktop-modal-flex { flex-direction: row; height: 100%; }
              .modal-image-container { width: 50%; max-width: 400px; height: auto; border-bottom: none; border-right: 1px solid var(--border-color); }
              .modal-scroll-area { padding: 32px; }
            }
          `}</style>

          <div className="modal-wrapper" style={{ backgroundColor: 'var(--surface-color)', borderRadius: '24px', display: 'flex', flexDirection: 'column', overflow: 'hidden', animation: 'slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1)', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)' }} onClick={e => e.stopPropagation()}>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid var(--border-color)', flexShrink: 0 }}>
              <h2 style={{ margin: 0, fontSize: '18px', fontWeight: '900', color: 'var(--text-main)', flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', paddingRight: '10px' }}>{activeItemModal.item_name}</h2>
              <button onClick={() => setActiveItemModal(null)} style={{ background: 'var(--surface-hover)', border: 'none', borderRadius: '50%', width: '32px', height: '32px', display: 'flex', justifyContent: 'center', alignItems: 'center', cursor: 'pointer', flexShrink: 0 }}>
                <MdClose size={20} color="var(--text-main)" />
              </button>
            </div>

            <div className="desktop-modal-flex" style={{ flexGrow: 1, overflow: 'hidden' }}>
              
              <div className="modal-image-container">
                {activeItemModal.image_url ? (
                  <img src={activeItemModal.image_url} alt={activeItemModal.item_name} style={{ width: '100%', height: '100%', objectFit: 'cover', backgroundColor: 'var(--surface-hover)' }} />
                ) : (
                  <div style={{ width: '100%', height: '100%', backgroundColor: 'var(--surface-hover)', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
                    <MdRestaurantMenu size={64} color="var(--icon-color)" />
                  </div>
                )}
              </div>

              <div className="modal-content-container">
                <div className="custom-scrollbar modal-scroll-area">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '8px' }}>
                    {/* 🚀 FIXED: Top price now dynamically updates based on the selected variant */}
                    <span style={{ fontSize: '24px', fontWeight: '900', color: 'var(--text-main)', lineHeight: '1' }}>
                      ₱{(calculateItemTotal() / itemQuantity).toFixed(2)}
                    </span>
                    
                    {/* 🚀 FIXED: Badge text changes depending on if a variant price is overriding the base price */}
                    <span style={{ fontSize: '11px', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', backgroundColor: 'var(--surface-hover)', padding: '4px 8px', borderRadius: '6px' }}>
                      {(calculateItemTotal() / itemQuantity) !== parseFloat(activeItemModal.price) ? 'Selected Price' : 'Base Price'}
                    </span>
                  </div>
                  {activeItemModal.description && (
                    <p style={{ margin: '0 0 20px 0', fontSize: '14px', color: 'var(--text-muted)', lineHeight: '1.5', overflowWrap: 'anywhere' }}>
                      {activeItemModal.description}
                    </p>
                  )}

                  {(() => {
                    let parsedOptions = [];
                    try { parsedOptions = typeof activeItemModal.options === 'string' ? JSON.parse(activeItemModal.options) : activeItemModal.options; } catch(e) {}
                    if (!Array.isArray(parsedOptions) || parsedOptions.length === 0) return null;

                    return parsedOptions.map((group, gIndex) => (
                      <div key={gIndex} style={{ marginBottom: '20px' }}>
                        <h3 style={{ margin: '0 0 10px 0', fontSize: '14px', fontWeight: '800', color: 'var(--text-main)' }}>{group.name}</h3>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                          {group.choices.map((choice, cIndex) => {
                            const isSelected = itemSelections[group.name]?.name === choice.name;
                            const priceDiff = parseFloat(choice.priceDiff);
                            return (
                              <button
                                key={cIndex}
                                onClick={() => setItemSelections(prev => ({ ...prev, [group.name]: choice }))}
                                style={{
                                  padding: '10px 16px', borderRadius: '12px', border: isSelected ? `2px solid ${brandColor}` : '1px solid var(--border-color)',
                                  backgroundColor: isSelected ? `${brandColor}15` : 'var(--surface-color)', color: isSelected ? brandColor : 'var(--text-main)',
                                  fontWeight: '700', fontSize: '13px', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '4px', transition: 'all 0.2s'
                                }}
                              >
                                <span>{choice.name}</span>
                                {/* 🚀 FIXED: Show absolute price on the variant button without the + sign */}
                                {priceDiff > 0 && <span style={{ fontSize: '11px', opacity: 0.8 }}>₱{priceDiff.toFixed(2)}</span>}
                              </button>
                            );  
                          })}
                        </div>
                      </div>
                    ));
                  })()}

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '20px', borderTop: '1px solid var(--border-color)' }}>
                    <span style={{ fontSize: '15px', fontWeight: '800', color: 'var(--text-main)' }}>Quantity</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '15px', backgroundColor: 'var(--surface-hover)', borderRadius: '50px', padding: '6px' }}>
                      <button onClick={() => setItemQuantity(Math.max(1, itemQuantity - 1))} style={{ width: '36px', height: '36px', borderRadius: '50%', border: 'none', backgroundColor: 'var(--surface-color)', color: 'var(--text-main)', fontSize: '20px', fontWeight: 'bold', display: 'flex', justifyContent: 'center', alignItems: 'center', cursor: 'pointer', boxShadow: '0 2px 5px rgba(0,0,0,0.05)' }}>-</button>
                      <span style={{ fontSize: '16px', fontWeight: '900', color: 'var(--text-main)', minWidth: '24px', textAlign: 'center' }}>{itemQuantity}</span>
                      <button onClick={() => setItemQuantity(itemQuantity + 1)} style={{ width: '36px', height: '36px', borderRadius: '50%', border: 'none', backgroundColor: 'var(--surface-color)', color: 'var(--text-main)', fontSize: '20px', fontWeight: 'bold', display: 'flex', justifyContent: 'center', alignItems: 'center', cursor: 'pointer', boxShadow: '0 2px 5px rgba(0,0,0,0.05)' }}>+</button>
                    </div>
                  </div>
                </div>

                <div style={{ padding: '20px', backgroundColor: 'var(--surface-color)', borderTop: '1px solid var(--border-color)', flexShrink: 0 }}>
                  <button 
                    onClick={() => {
                      const total = calculateItemTotal();
                      addToList(activeItemModal, store, itemSelections, itemQuantity, total);
                      setActiveItemModal(null);
                      setToast(`Added ${itemQuantity}x ${activeItemModal.item_name} (₱${total.toFixed(2)})`);
                      setTimeout(() => setToast(null), 3500);
                    }}
                    style={{ width: '100%', padding: '16px', backgroundColor: brandColor, color: 'white', border: 'none', borderRadius: '14px', fontWeight: '900', fontSize: '15px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', boxShadow: `0 8px 20px ${brandColor}40` }}
                  >
                    <span>Add to List</span>
                    <span>₱{calculateItemTotal().toFixed(2)}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      </div>

      <div style={{ height: '8px', backgroundColor: 'var(--surface-hover)', width: '100%', margin: '0' }} />

      {/* ========================================================= */}
      {/* 🚀 REVIEWS SECTION (Shared)                               */}
      {/* ========================================================= */}
      <div id="reviews-section" className="shared-container" style={{ maxWidth: '1000px', margin: '0 auto', scrollMarginTop: '80px', paddingBottom: '100px' }}>
        <h2 style={{ margin: '0 0 30px 0', fontSize: '24px', fontWeight: '900', color: 'var(--text-main)' }}>Reviews</h2>

        {totalReviews > 0 && (
          <div style={{ display: 'flex', gap: '30px', alignItems: 'center', marginBottom: '40px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: '100px' }}>
              <div style={{ fontSize: '48px', fontWeight: '900', color: 'var(--text-main)', lineHeight: '1' }}>{averageRating}</div>
              <div style={{ display: 'flex', margin: '8px 0' }}>
                {[1, 2, 3, 4, 5].map(star => <MdStar key={star} size={20} color={star <= Math.round(averageRating) ? '#F59E0B' : 'var(--border-color)'} />)}
              </div>
              <div style={{ fontSize: '13px', color: 'var(--text-muted)', fontWeight: '600' }}>{totalReviews} rating{totalReviews === 1 ? '' : 's'}</div>
            </div>

            <div style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', gap: '8px', maxWidth: '400px', minWidth: '200px' }}>
              {[5, 4, 3, 2, 1].map(star => {
                const count = distribution[star];
                const percentage = totalReviews > 0 ? (count / totalReviews) * 100 : 0;
                return (
                  <div key={star} style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                    <span style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-muted)', minWidth: '16px' }}>{star}</span>
                    <div style={{ flexGrow: 1, height: '6px', backgroundColor: 'var(--surface-hover)', borderRadius: '3px', overflow: 'hidden' }}>
                      <div style={{ width: `${percentage}%`, height: '100%', backgroundColor: '#F59E0B', borderRadius: '3px' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {totalReviews > 0 && (
          <div className="custom-scrollbar" style={{ display: 'flex', gap: '10px', overflowX: 'auto', paddingBottom: '10px', marginBottom: '30px' }}>
            {['All', 5, 4, 3, 2, 1].map(val => (
              <button
                key={val}
                onClick={() => { setFilterRating(val); setVisibleCount(5); }}
                style={{
                  display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 20px', borderRadius: '24px',
                  backgroundColor: filterRating === val ? 'var(--text-main)' : 'var(--surface-color)',
                  color: filterRating === val ? 'var(--bg-color)' : 'var(--text-muted)',
                  border: filterRating === val ? `1px solid var(--text-main)` : '1px solid var(--border-color)',
                  fontWeight: '800', fontSize: '13px', cursor: 'pointer', whiteSpace: 'nowrap', transition: 'all 0.2s'
                }}
              >
                <MdStar size={16} color={filterRating === val ? '#F59E0B' : 'var(--icon-color)'} /> {val === 'All' ? 'All' : val}
              </button>
            ))}
          </div>
        )}

        <div ref={reviewFormRef} style={{ backgroundColor: 'var(--surface-color)', padding: '24px', borderRadius: '20px', border: '1px solid var(--border-color)', marginBottom: '40px', boxShadow: '0 4px 15px rgba(0,0,0,0.02)' }}>
          {!session ? (
            <div style={{ textAlign: 'center', padding: '10px 0' }}>
              <h4 style={{ margin: '0 0 10px 0', fontSize: '18px', color: 'var(--text-main)', fontWeight: '800' }}>Want to leave a review?</h4>
              <button onClick={() => navigate('/login')} style={{ padding: '12px 28px', backgroundColor: brandColor, color: 'white', border: 'none', borderRadius: '12px', fontWeight: '800', cursor: 'pointer', fontSize: '14px', boxShadow: '0 4px 10px rgba(0,0,0,0.1)' }}>Sign In to Review</button>
            </div>
          ) : (
            <form onSubmit={handleSubmitReview}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                <h4 style={{ margin: 0, fontSize: '16px', color: 'var(--text-main)', fontWeight: '800' }}>{editingReviewId ? 'Edit your review' : 'Rate your experience'}</h4>
                {editingReviewId && (
                  <button type="button" onClick={() => { setEditingReviewId(null); setRating(0); setComment(''); setReviewPhotos([]); }} style={{ background: 'none', border: 'none', color: '#EF4444', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}>Cancel Edit</button>
                )}
              </div>
              
              <div style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <button key={star} type="button" onClick={() => setRating(star)} onMouseEnter={() => setHoverRating(star)} onMouseLeave={() => setHoverRating(0)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
                    {star <= (hoverRating || rating) ? <MdStar size={36} color="#F59E0B" /> : <MdStarBorder size={36} color="var(--icon-color)" />}
                  </button>
                ))}
              </div>

              <div style={{ position: 'relative', marginBottom: '15px' }}>
                <textarea 
                  placeholder="Share details of your own experience at this place..." 
                  value={comment} 
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val.split('\n').length <= 6) {
                      setComment(val);
                    }
                  }} 
                  maxLength={500} 
                  style={{ width: '100%', padding: '16px', borderRadius: '16px', border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-color)', color: 'var(--text-main)', boxSizing: 'border-box', minHeight: '120px', fontSize: '15px', fontFamily: 'inherit', resize: 'vertical', outlineColor: brandColor }} 
                />
                <div style={{ position: 'absolute', bottom: '12px', right: '16px', fontSize: '12px', color: 'var(--text-muted)', fontWeight: '600' }}>
                  {comment.length}/500
                </div>
              </div>

              {reviewPhotos.length > 0 && (
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '15px' }}>
                  {reviewPhotos.map((item, idx) => {
                    const previewUrl = typeof item === 'string' ? item : URL.createObjectURL(item);
                    return (
                      <div key={idx} style={{ position: 'relative', width: '70px', height: '70px', borderRadius: '10px', backgroundImage: `url(${previewUrl})`, backgroundSize: 'cover', backgroundPosition: 'center', border: '1px solid var(--border-color)' }}>
                        <button type="button" onClick={() => removePhoto(idx)} style={{ position: 'absolute', top: '-8px', right: '-8px', background: '#EF4444', color: 'white', border: 'none', borderRadius: '50%', width: '24px', height: '24px', cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center' }}><MdClose size={14} /></button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-main)', fontWeight: '800', fontSize: '13px', cursor: reviewPhotos.length >= 4 ? 'not-allowed' : 'pointer', padding: '10px 16px', backgroundColor: 'var(--bg-color)', border: '1px solid var(--border-color)', borderRadius: '12px', opacity: reviewPhotos.length >= 4 ? 0.6 : 1, transition: 'all 0.2s' }}>
                  <MdImage size={20} color={brandColor} /> <span className="desktop-ui">{reviewPhotos.length >= 4 ? 'Max 4 Photos' : 'Attach Photos'}</span>
                  <input type="file" multiple accept="image/*" onChange={handlePhotoSelect} style={{ display: 'none' }} disabled={isSubmittingReview || reviewPhotos.length >= 4} />
                </label>

                <button type="submit" disabled={isSubmittingReview || rating === 0} style={{ padding: '12px 28px', backgroundColor: rating === 0 ? 'var(--icon-color)' : brandColor, color: 'white', border: 'none', borderRadius: '12px', fontWeight: '800', fontSize: '14px', cursor: isSubmittingReview || rating === 0 ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: '8px', boxShadow: rating !== 0 ? '0 4px 10px rgba(0,0,0,0.1)' : 'none' }}>
                  {isSubmittingReview ? 'Posting...' : <><MdSend size={18} /> {editingReviewId ? 'Update' : 'Post'}</>}
                </button>
              </div>
            </form>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {displayedReviews.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)', fontSize: '15px', fontWeight: '500' }}>
              {filterRating === 'All' ? 'No reviews yet. Be the first to review this place!' : `No ${filterRating}-star reviews yet.`}
            </div>
          ) : (
            displayedReviews.map(review => {
              const likesCount = review.review_likes?.length || 0;
              const isLikedByMe = session && review.review_likes?.some(like => like.user_id === session.user.id);
              const isAnimating = animatingLikeId === review.id;

              const isOwnReview = session?.user?.id === review.user_id;
              const liveAvatar = isOwnReview
                ? (session.user.user_metadata?.custom_avatar_url ||
                   session.user.user_metadata?.avatar_url ||
                   session.user.user_metadata?.picture ||
                   review.reviewer_avatar)
                : review.reviewer_avatar;
              const liveName = isOwnReview
                ? (session.user.user_metadata?.full_name || review.reviewer_name)
                : review.reviewer_name;

              return (
                <div key={review.id} style={{ paddingBottom: '24px', borderBottom: '1px solid var(--border-color)', position: 'relative' }}>
                  
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
                    <div 
                      onClick={() => navigate(`/user/${review.user_id}`)} 
                      style={{ display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}
                    >
                      <div style={{ width: '40px', height: '40px', borderRadius: '50%', overflow: 'hidden' }}>
                        <Avatar src={liveAvatar} name={liveName} size="40px" color={brandColor} />
                      </div>
                      <div>
                        <div style={{ fontSize: '15px', fontWeight: '800', color: 'var(--text-main)' }}>{liveName || 'LocalLook User'}</div>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '600' }}>{timeAgo(review.created_at)}</div>
                      </div>
                    </div>
                    
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <span style={{ fontSize: '14px', fontWeight: '800', color: 'var(--text-main)' }}>{review.rating.toFixed(1)}</span>
                        <div style={{ display: 'flex' }}>{[...Array(5)].map((_, i) => <MdStar key={i} size={16} color={i < review.rating ? '#F59E0B' : 'var(--border-color)'} />)}</div>
                      </div>
                      
                      <div style={{ position: 'relative' }}>
                        <button onClick={() => setActiveMenuId(activeMenuId === review.id ? null : review.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px', color: 'var(--text-muted)' }}><MdMoreVert size={20} /></button>
                        {activeMenuId === review.id && (
                          <>
                            <div style={{ position: 'absolute', top: '100%', right: 0, backgroundColor: 'var(--surface-color)', border: '1px solid var(--border-color)', borderRadius: '12px', boxShadow: '0 8px 20px rgba(0,0,0,0.2)', zIndex: 100, width: '140px', overflow: 'hidden' }}>
                              {session?.user?.id === review.user_id ? (
                                <button onClick={() => handleAction('delete', review)} style={{ width: '100%', padding: '12px', textAlign: 'left', background: 'none', border: 'none', cursor: 'pointer', fontSize: '14px', color: '#DC2626', fontWeight: '600' }}>Delete</button>
                              ) : (
                                <button onClick={() => handleAction('report', review)} style={{ width: '100%', padding: '12px', textAlign: 'left', background: 'none', border: 'none', cursor: 'pointer', fontSize: '14px', color: 'var(--text-main)', fontWeight: '600' }}>Report</button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  
                  {review.comment && (
                    <p style={{ 
                      margin: '0 0 16px 0', 
                      fontSize: '14px', 
                      color: 'var(--text-main)', 
                      lineHeight: '1.6',
                      whiteSpace: 'pre-wrap', 
                      wordBreak: 'break-word' 
                    }}>
                      {review.comment}
                    </p>
                  )}
                  
                {review.photo_urls && review.photo_urls.length > 0 && (
                  <div className="custom-scrollbar" style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '4px', marginBottom: '16px' }}>
                    {review.photo_urls.map((url, idx) => (
                      <div key={idx} onClick={() => openLightbox(review.photo_urls, idx)} style={{ width: '90px', height: '90px', borderRadius: '12px', backgroundImage: `url(${url})`, backgroundSize: 'cover', backgroundPosition: 'center', cursor: 'pointer', flexShrink: 0, border: '1px solid var(--border-color)' }} />
                    ))}
                  </div>
                )}

                <div style={{ padding: '0 0 16px 0', display: 'flex', alignItems: 'center' }}>
                  <button 
                    onClick={() => toggleLike(review.id, isLikedByMe)}
                    style={{ 
                      display: 'flex', 
                      alignItems: 'center', 
                      gap: '6px', 
                      background: 'none', 
                      border: 'none', 
                      padding: 0, 
                      cursor: 'pointer', 
                      color: isLikedByMe ? brandColor : 'var(--text-muted)', 
                      transition: 'color 0.2s', 
                      outline: 'none' 
                    }}
                  >
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      transform: isAnimating ? 'scale(1.4)' : 'scale(1)',
                      transition: 'transform 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275)'
                    }}>
                      {isLikedByMe ? <VscThumbsupFilled size={20} /> : <VscThumbsup size={20} />}
                    </div>
                    <span style={{ fontSize: '13px', fontWeight: '700' }}>
                      {likesCount > 0 ? likesCount : 'Helpful'}
                    </span>
                  </button>
                </div>

                {review.owner_reply && (
                  <div style={{ padding: '0' }}>
                    <div style={{ 
                      backgroundColor: 'var(--surface-color)', 
                      padding: '16px', 
                      borderRadius: '12px', 
                      border: '1px solid var(--border-color)', 
                      position: 'relative', 
                      zIndex: 2
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                        <div style={{ width: '28px', height: '28px', borderRadius: '50%', backgroundColor: 'var(--bg-color)', border: `1px solid ${brandColor}`, display: 'flex', justifyContent: 'center', alignItems: 'center', flexShrink: 0 }}>
                          <MdStorefront size={14} color={brandColor} />
                        </div>
                        <span style={{ fontSize: '13px', fontWeight: '800', color: 'var(--text-main)' }}>Response from {store?.store_name || 'Owner'}</span>
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '500' }}>· {timeAgo(review.owner_reply_created_at)}</span>
                      </div>
                      <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-main)', lineHeight: '1.6', whiteSpace: 'pre-wrap', wordBreak: 'break-word', paddingLeft: '36px' }}>
                        {review.owner_reply}
                      </p>
                    </div>
                  </div>
                )}

                </div>
              );
            })
          )}
        </div>

        {filteredReviews.length > visibleCount && (
          <div style={{ paddingTop: '20px', display: 'flex', justifyContent: 'flex-start' }}>
            <button 
              onClick={() => setVisibleCount(prev => prev + 5)}
              style={{ background: 'none', border: 'none', padding: 0, color: brandColor, fontWeight: '800', fontSize: '14px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
            >
              Read more reviews <MdExpandMore size={20} />
            </button>
          </div>
        )}

      </div>

        {toast && (
        <div style={{
          position: 'fixed', bottom: '24px', left: '50%', transform: 'translateX(-50%)',
          zIndex: 999999, backgroundColor: '#0F172A', color: '#FFFFFF',
          padding: '12px 18px', borderRadius: '14px', boxShadow: '0 10px 30px rgba(0,0,0,0.25)',
          display: 'flex', alignItems: 'center', gap: '14px', fontSize: '13.5px', fontWeight: '700',
          border: '1px solid rgba(255,255,255,0.12)', maxWidth: '90vw'
        }}>
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{toast}</span>
          <button
            onClick={() => { setToast(null); navigate('/my-list'); }}
            style={{ background: 'none', border: 'none', color: '#60A5FA', fontWeight: '800', fontSize: '13px', cursor: 'pointer', padding: 0, flexShrink: 0 }}
          >
            View List
          </button>
        </div>
      )}
    </div>
  );
}