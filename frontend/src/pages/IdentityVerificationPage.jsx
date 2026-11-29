import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import {
  MdUploadFile,
  MdCheckCircle,
  MdPendingActions,
  MdWarning,
  MdStorefront,
  MdBadge,
  MdLockOutline,
  MdClose,
  MdPictureAsPdf
} from 'react-icons/md';

const ALLOWED_ID_TYPES = [
  { value: 'philid', label: 'PhilID / ePhilID (National ID)' },
  { value: 'drivers_license', label: "Driver's License (LTO)" },
  { value: 'passport', label: 'Philippine Passport' },
  { value: 'umid_sss', label: 'UMID / SSS / GSIS ID' },
  { value: 'postal_voters', label: "Postal ID or Voter's ID / Certificate" },
  { value: 'business_permit', label: 'DTI Certificate or Barangay Business Permit' }
];

const MAX_FILE_SIZE_MB = 5;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export default function IdentityVerificationPage() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  // KYC State
  const [kycProfile, setKycProfile] = useState(null);
  const [rejectionMessage, setRejectionMessage] = useState(null);
  const [formError, setFormError] = useState('');
  const [previewUrl, setPreviewUrl] = useState(null);
  const [privacyAgreed, setPrivacyAgreed] = useState(false);

  const [formData, setFormData] = useState({
    first_name: '',
    last_name: '',
    phone_number: '',
    id_type: '',
    idFile: null
  });

  useEffect(() => {
    const fetchUserAndKyc = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        navigate('/login');
        return;
      }
      setUser(session.user);

      const { data } = await supabase
        .from('merchant_profiles')
        .select('*')
        .eq('id', session.user.id)
        .maybeSingle();

      if (data) {
        setKycProfile(data);

        // Pre-fill existing details so rejected users don't have to retype everything
        if (data.kyc_status === 'rejected') {
          const fallbackParts = (data.full_legal_name || '').trim().split(/\s+/);
          const fallbackFirst = fallbackParts[0] || '';
          const fallbackLast = fallbackParts.slice(1).join(' ') || '';

          setFormData(prev => ({
            ...prev,
            first_name: data.first_name || fallbackFirst,
            last_name: data.last_name || fallbackLast,
            phone_number: data.phone_number || '',
            id_type: data.id_type || ''
          }));

          const { data: noteData } = await supabase
            .from('notifications')
            .select('message')
            .eq('user_id', session.user.id)
            .eq('title', 'Verification Failed')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (noteData) {
            const cleanMessage = noteData.message
              .replace('Your verification was rejected: ', '')
              .replace('\n\nPlease resubmit your documents.', '');
            setRejectionMessage(cleanMessage);
          }
        }
      }
      setLoading(false);
    };

    fetchUserAndKyc();
  }, [navigate]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormError('');
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleFileChange = (e) => {
    setFormError('');
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setFormError('Invalid file format. Please upload a JPG, PNG, WebP image, or PDF.');
      e.target.value = '';
      return;
    }

    if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
      setFormError(`File is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Maximum allowed size is ${MAX_FILE_SIZE_MB} MB.`);
      e.target.value = '';
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(file.type.startsWith('image/') ? URL.createObjectURL(file) : null);
    setFormData(prev => ({ ...prev, idFile: file }));
  };

  const clearSelectedFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setFormData(prev => ({ ...prev, idFile: null }));
  };

  const getExtensionFromMime = (mimeType) => {
    const map = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'application/pdf': 'pdf'
    };
    return map[mimeType] || 'jpg';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const cleanFirst = formData.first_name.trim();
    const cleanLast = formData.last_name.trim();
    const cleanPhone = formData.phone_number.trim();

    if (!cleanFirst || !cleanLast) {
      setFormError('Please enter both your first name and last name as shown on your ID.');
      return;
    }

    if (!/^(09|\+639)\d{9}$/.test(cleanPhone.replace(/[\s-]/g, ''))) {
      setFormError('Please enter a valid Philippine mobile number (e.g., 09171234567).');
      return;
    }

    if (!formData.id_type) {
      setFormError('Please select the type of ID or document you are uploading.');
      return;
    }

    if (!formData.idFile) {
      setFormError('Please upload a clear photo or PDF of the front of your selected ID.');
      return;
    }

    if (!privacyAgreed) {
      setFormError('Please agree to the Data Privacy notice before submitting.');
      return;
    }

    setUploading(true);

    try {
      const folderPath = `${user.id}`;

      const { data: existingStorageFiles } = await supabase.storage
        .from('kyc-documents')
        .list(folderPath);

      if (existingStorageFiles && existingStorageFiles.length > 0) {
        const filesToDelete = existingStorageFiles
          .filter(file => file.name !== '.emptyFolderPlaceholder')
          .map(file => `${folderPath}/${file.name}`);

        if (filesToDelete.length > 0) {
          await supabase.storage.from('kyc-documents').remove(filesToDelete);
        }
      }

      const fileExt = getExtensionFromMime(formData.idFile.type);
      const fileName = `${folderPath}/gov-id-${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('kyc-documents')
        .upload(fileName, formData.idFile);

      if (uploadError) throw uploadError;

      const profileData = {
        id: user.id,
        first_name: cleanFirst,
        last_name: cleanLast,
        full_legal_name: `${cleanFirst} ${cleanLast}`,
        phone_number: cleanPhone,
        id_type: formData.id_type,
        gov_id_url: fileName,
        kyc_status: 'pending'
      };

      const { error: dbError } = await supabase
        .from('merchant_profiles')
        .upsert([profileData]);

      if (dbError) throw dbError;

      setKycProfile({ ...profileData, kyc_status: 'pending' });
    } catch (error) {
      console.error('Verification error:', error);
      setFormError('Failed to submit verification: ' + error.message);
    } finally {
      setUploading(false);
    }
  };

  if (loading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          backgroundColor: '#020617',
          color: '#94A3B8',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          padding: '50px',
          fontFamily: '"Plus Jakarta Sans", sans-serif'
        }}
      >
        Loading securely...
      </div>
    );
  }

  const inputStyle = {
    width: '100%',
    padding: '13px 14px',
    border: '1px solid #334155',
    borderRadius: '12px',
    boxSizing: 'border-box',
    fontSize: '16px', // Prevents iOS Safari auto-zoom on mobile
    backgroundColor: '#1E293B',
    color: '#F8FAFC',
    colorScheme: 'dark',
    outline: 'none',
    fontFamily: 'inherit'
  };

  const labelStyle = {
    display: 'block',
    fontSize: '13px',
    fontWeight: '700',
    color: '#CBD5E1',
    marginBottom: '6px'
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: '#020617',
        color: '#F8FAFC',
        colorScheme: 'dark',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '28px 16px',
        fontFamily: '"Plus Jakarta Sans", sans-serif'
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '580px',
          backgroundColor: '#0F172A',
          border: '1px solid #1E293B',
          borderRadius: '24px',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.55)',
          overflow: 'hidden'
        }}
      >
        {/* Header */}
        <div
          style={{
            background: 'linear-gradient(180deg, #1E293B 0%, #0F172A 100%)',
            borderBottom: '1px solid #1E293B',
            padding: '28px 24px',
            textAlign: 'center'
          }}
        >
          <div
            style={{
              width: '56px',
              height: '56px',
              backgroundColor: 'rgba(37, 99, 235, 0.18)',
              border: '1px solid rgba(59, 130, 246, 0.4)',
              borderRadius: '50%',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              margin: '0 auto 14px auto',
              color: '#60A5FA'
            }}
          >
            <MdStorefront size={28} />
          </div>
          <h1 style={{ color: '#F8FAFC', margin: 0, fontSize: '22px', fontWeight: '800' }}>
            Merchant Verification
          </h1>
          <p style={{ color: '#94A3B8', margin: '8px 0 0 0', fontSize: '14px', lineHeight: '1.5' }}>
            Verify your identity once so shoppers know your store is legitimate.
          </p>
        </div>

        <div style={{ padding: '24px' }}>
          {/* STATE 1: PENDING */}
          {kycProfile?.kyc_status === 'pending' && (
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              <MdPendingActions size={58} color="#FBBF24" style={{ marginBottom: '14px' }} />
              <h2 style={{ color: '#F8FAFC', fontSize: '20px', fontWeight: '800', margin: '0 0 10px 0' }}>
                Verification in Progress
              </h2>
              <p style={{ color: '#94A3B8', fontSize: '14px', lineHeight: '1.6', margin: 0 }}>
                Your document has been securely submitted. Our team is reviewing your profile—this usually takes 1–2 business days. Updates will be sent to{' '}
                <strong style={{ color: '#F8FAFC' }}>{user?.email}</strong>.
              </p>
              <button
                onClick={() => navigate('/')}
                style={{
                  marginTop: '22px',
                  padding: '12px 24px',
                  backgroundColor: '#1E293B',
                  color: '#E2E8F0',
                  border: '1px solid #334155',
                  borderRadius: '12px',
                  fontWeight: '700',
                  fontSize: '14px',
                  cursor: 'pointer'
                }}
              >
                Return Home
              </button>
            </div>
          )}

          {/* STATE 2: APPROVED */}
          {kycProfile?.kyc_status === 'approved' && (
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              <MdCheckCircle size={58} color="#34D399" style={{ marginBottom: '14px' }} />
              <h2 style={{ color: '#F8FAFC', fontSize: '20px', fontWeight: '800', margin: '0 0 10px 0' }}>
                Identity Verified!
              </h2>
              <p style={{ color: '#94A3B8', fontSize: '14px', lineHeight: '1.6', margin: 0 }}>
                You now have full access to create and manage your local business on LocalLook.
              </p>
              <button
                onClick={() => navigate('/create-business')}
                style={{
                  marginTop: '22px',
                  padding: '14px 28px',
                  backgroundColor: '#2563EB',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: '12px',
                  fontWeight: '800',
                  fontSize: '15px',
                  cursor: 'pointer',
                  boxShadow: '0 4px 20px rgba(37, 99, 235, 0.35)'
                }}
              >
                Create Your First Store
              </button>
            </div>
          )}

          {/* STATE 3: FORM (Null or Rejected) */}
          {(!kycProfile || kycProfile.kyc_status === 'rejected') && (
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              {kycProfile?.kyc_status === 'rejected' && (
                <div
                  style={{
                    padding: '14px',
                    backgroundColor: 'rgba(239, 68, 68, 0.12)',
                    border: '1px solid rgba(248, 113, 113, 0.35)',
                    borderRadius: '12px',
                    display: 'flex',
                    gap: '10px'
                  }}
                >
                  <MdWarning size={22} color="#F87171" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <h3 style={{ margin: '0 0 4px 0', color: '#FCA5A5', fontSize: '14px', fontWeight: '800' }}>
                      Verification Needs Attention
                    </h3>
                    <p style={{ margin: 0, color: '#FECACA', fontSize: '13px', lineHeight: '1.5' }}>
                      Reason: {rejectionMessage || 'Document unreadable or mismatched name.'} Please review your details below and upload a clearer photo.
                    </p>
                  </div>
                </div>
              )}

              {formError && (
                <div
                  role="alert"
                  style={{
                    padding: '12px 14px',
                    backgroundColor: 'rgba(239, 68, 68, 0.14)',
                    border: '1px solid rgba(248, 113, 113, 0.4)',
                    borderRadius: '12px',
                    color: '#FCA5A5',
                    fontSize: '13px',
                    fontWeight: '600',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px'
                  }}
                >
                  <MdWarning size={18} color="#F87171" style={{ flexShrink: 0 }} />
                  <span>{formError}</span>
                </div>
              )}

              {/* Read-only Account Email */}
              <div
                style={{
                  padding: '11px 14px',
                  backgroundColor: '#1E293B',
                  border: '1px solid #334155',
                  borderRadius: '12px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '6px'
                }}
              >
                <span style={{ fontSize: '12px', fontWeight: '700', color: '#94A3B8' }}>Account Email</span>
                <span style={{ fontSize: '13px', fontWeight: '700', color: '#F8FAFC' }}>{user?.email}</span>
              </div>

              {/* Split First Name & Last Name */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                  gap: '14px'
                }}
              >
                <div>
                  <label htmlFor="first_name" style={labelStyle}>
                    First Name
                  </label>
                  <input
                    id="first_name"
                    type="text"
                    name="first_name"
                    autoComplete="given-name"
                    required
                    placeholder="e.g., Juan"
                    value={formData.first_name}
                    onChange={handleInputChange}
                    style={inputStyle}
                  />
                </div>

                <div>
                  <label htmlFor="last_name" style={labelStyle}>
                    Last Name
                  </label>
                  <input
                    id="last_name"
                    type="text"
                    name="last_name"
                    autoComplete="family-name"
                    required
                    placeholder="e.g., Dela Cruz"
                    value={formData.last_name}
                    onChange={handleInputChange}
                    style={inputStyle}
                  />
                </div>
              </div>

              {/* Mobile Number */}
              <div>
                <label htmlFor="phone_number" style={labelStyle}>
                  Mobile Number
                </label>
                <input
                  id="phone_number"
                  type="tel"
                  name="phone_number"
                  autoComplete="tel"
                  required
                  placeholder="09171234567"
                  value={formData.phone_number}
                  onChange={handleInputChange}
                  style={inputStyle}
                />
                <span style={{ display: 'block', fontSize: '12px', color: '#94A3B8', marginTop: '5px' }}>
                  Used only if our team needs to reach you about your store verification—never shown publicly.
                </span>
              </div>

              {/* Accepted IDs Info Box */}
              <div
                style={{
                  padding: '14px',
                  backgroundColor: 'rgba(37, 99, 235, 0.12)',
                  border: '1px solid rgba(59, 130, 246, 0.3)',
                  borderRadius: '12px'
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    color: '#93C5FD',
                    fontSize: '13px',
                    fontWeight: '800',
                    marginBottom: '6px'
                  }}
                >
                  <MdBadge size={18} />
                  <span>Accepted IDs & Business Documents (Front Only)</span>
                </div>
                <ul
                  style={{
                    margin: 0,
                    paddingLeft: '18px',
                    color: '#BFDBFE',
                    fontSize: '12.5px',
                    lineHeight: '1.6'
                  }}
                >
                  <li>PhilID / ePhilID (National ID), Passport, or LTO Driver&apos;s License</li>
                  <li>UMID, SSS, GSIS, Postal ID, or Voter&apos;s ID / Certificate</li>
                  <li>DTI Business Name Certificate or Barangay Business Permit</li>
                </ul>
              </div>

              {/* ID Type Selector */}
              <div>
                <label htmlFor="id_type" style={labelStyle}>
                  Select Document / ID Type
                </label>
                <select
                  id="id_type"
                  name="id_type"
                  required
                  value={formData.id_type}
                  onChange={handleInputChange}
                  style={inputStyle}
                >
                  <option value="" disabled>
                    -- Choose the ID you will upload --
                  </option>
                  {ALLOWED_ID_TYPES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Front ID Upload Box with Preview */}
              <div>
                <label style={labelStyle}>Upload Front of Document / ID</label>

                {!formData.idFile ? (
                  <label
                    style={{
                      border: '2px dashed #334155',
                      padding: '22px 16px',
                      borderRadius: '14px',
                      textAlign: 'center',
                      backgroundColor: '#1E293B',
                      cursor: uploading ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '6px'
                    }}
                  >
                    <MdUploadFile size={32} color="#60A5FA" />
                    <span style={{ fontSize: '14px', fontWeight: '800', color: '#F8FAFC' }}>
                      Tap to Upload Front Photo or PDF
                    </span>
                    <span style={{ fontSize: '12px', color: '#94A3B8' }}>
                      Make sure your name and photo are clear (JPG, PNG, WebP, or PDF • Max {MAX_FILE_SIZE_MB} MB)
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      onChange={handleFileChange}
                      disabled={uploading}
                      style={{ display: 'none' }}
                    />
                  </label>
                ) : (
                  <div
                    style={{
                      border: '1px solid #334155',
                      borderRadius: '14px',
                      padding: '12px',
                      backgroundColor: '#1E293B',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                      {previewUrl ? (
                        <img
                          src={previewUrl}
                          alt="Selected ID preview"
                          style={{
                            width: '54px',
                            height: '54px',
                            objectFit: 'cover',
                            borderRadius: '8px',
                            border: '1px solid #475569',
                            flexShrink: 0
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: '54px',
                            height: '54px',
                            borderRadius: '8px',
                            backgroundColor: 'rgba(239, 68, 68, 0.15)',
                            color: '#F87171',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                          }}
                        >
                          <MdPictureAsPdf size={28} />
                        </div>
                      )}
                      <div style={{ minWidth: 0 }}>
                        <p
                          style={{
                            margin: 0,
                            fontSize: '13px',
                            fontWeight: '700',
                            color: '#F8FAFC',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis'
                          }}
                        >
                          {formData.idFile.name}
                        </p>
                        <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#34D399', fontWeight: '600' }}>
                          {(formData.idFile.size / 1024 / 1024).toFixed(2)} MB • Ready to upload
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={clearSelectedFile}
                      disabled={uploading}
                      aria-label="Remove selected file"
                      style={{
                        border: '1px solid #475569',
                        backgroundColor: '#0F172A',
                        color: '#CBD5E1',
                        borderRadius: '8px',
                        padding: '6px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                      }}
                    >
                      <MdClose size={18} />
                    </button>
                  </div>
                )}
              </div>

              {/* RA 10173 Privacy Consent */}
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  fontSize: '12.5px',
                  color: '#94A3B8',
                  lineHeight: '1.5',
                  cursor: 'pointer'
                }}
              >
                <input
                  type="checkbox"
                  checked={privacyAgreed}
                  onChange={(e) => {
                    setFormError('');
                    setPrivacyAgreed(e.target.checked);
                  }}
                  style={{ marginTop: '3px', width: '16px', height: '16px', accentColor: '#3B82F6', flexShrink: 0 }}
                />
                <span>
                  I consent to LocalLook processing my name, mobile number, and ID solely for merchant verification in accordance with the{' '}
                  <Link to="/privacy-policy" style={{ color: '#60A5FA', fontWeight: '700', textDecoration: 'none' }}>
                    Privacy Policy
                  </Link>{' '}
                  and RA 10173 (Data Privacy Act of 2012).
                </span>
              </label>

              <button
                type="submit"
                disabled={uploading}
                style={{
                  marginTop: '4px',
                  padding: '15px',
                  backgroundColor: '#2563EB',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: '12px',
                  fontWeight: '800',
                  fontSize: '15px',
                  cursor: uploading ? 'not-allowed' : 'pointer',
                  opacity: uploading ? 0.7 : 1,
                  boxShadow: '0 4px 20px rgba(37, 99, 235, 0.35)'
                }}
              >
                {uploading ? 'Securely Uploading...' : 'Submit Identity for Verification'}
              </button>
            </form>
          )}
        </div>
      </div>

      <p
        style={{
          marginTop: '18px',
          color: '#64748B',
          fontSize: '12px',
          display: 'flex',
          alignItems: 'center',
          gap: '5px',
          textAlign: 'center'
        }}
      >
        <MdLockOutline size={15} /> Protected under RA 10173 • Documents are stored privately and never shared publicly.
      </p>
    </div>
  );
}