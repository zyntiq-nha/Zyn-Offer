'use client'

import { useState, useRef } from 'react'
import { supabase, Role, Tenure } from '@/lib/supabase'
import { getAvailableTenuresForRole } from '@/lib/role-tenure-mapping'
import { ServerFileUpload } from '@/lib/server-file-upload'
import { X, Send, CheckCircle, AlertCircle, Download, Loader2, Mail } from 'lucide-react'
import { generateOfferLetter, formatDate } from '@/lib/docx-generator'
import { validateApplicationForm } from '@/lib/validation'

interface ApplicationFormProps {
  roles: Role[]
  tenures: Tenure[]
  onClose?: () => void
  inline?: boolean
}

interface FormData {
  first_name: string
  last_name: string
  father_name: string
  college_name: string
  address: string
  email: string
  phone: string
  role_id: string
  tenure_id: string
  // File uploads
  aadhar_front: File | null
  aadhar_back: File | null
  photo: File | null
  college_id: File | null
  marksheet_12th: File | null
}

export default function ApplicationForm({ roles, tenures, onClose, inline }: ApplicationFormProps) {
  const [formData, setFormData] = useState<FormData>({
    first_name: '',
    last_name: '',
    father_name: '',
    college_name: '',
    address: '',
    email: '',
    phone: '',
    role_id: '',
    tenure_id: '',
    // File uploads
    aadhar_front: null,
    aadhar_back: null,
    photo: null,
    college_id: null,
    marksheet_12th: null
  })

  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState('')
  const [availableTenures, setAvailableTenures] = useState<Tenure[]>([])
  const [uploadProgress, setUploadProgress] = useState<{ [key: string]: boolean }>({})
  const [fileErrors, setFileErrors] = useState<{ [key: string]: string }>({})

  // Email verification states
  const [showEmailCheckModal, setShowEmailCheckModal] = useState(true)
  const [checkEmail, setCheckEmail] = useState('')
  const [checkLoading, setCheckLoading] = useState(false)
  const [existingUser, setExistingUser] = useState<any>(null)
  const [checkError, setCheckError] = useState('')
  const [downloadingLetter, setDownloadingLetter] = useState(false)
  const [downloadError, setDownloadError] = useState('')
  const [downloadSuccess, setDownloadSuccess] = useState(false)

  // Generate a STABLE session ID once when the form mounts.
  const formSessionId = useRef<string>(`session_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`)

  const handleEmailCheck = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!checkEmail || !/.+@.+\..+/.test(checkEmail)) {
      setCheckError('Please enter a valid email address.')
      return
    }
    setCheckLoading(true)
    setCheckError('')
    setExistingUser(null)

    try {
      const { data, error: queryError } = await supabase
        .from('users')
        .select('*')
        .eq('email', checkEmail.trim().toLowerCase())

      if (queryError) {
        throw new Error(queryError.message || 'Failed to verify email.')
      }

      if (data && data.length > 0) {
        setExistingUser(data[0])
      } else {
        // User does not exist, close modal and prefill email in form
        setFormData(prev => ({ ...prev, email: checkEmail.trim().toLowerCase() }))
        setShowEmailCheckModal(false)
      }
    } catch (err: any) {
      setCheckError(err.message || 'Something went wrong while verifying email.')
    } finally {
      setCheckLoading(false)
    }
  }

  const handleDownloadExistingOffer = async () => {
    if (!existingUser) return
    setDownloadingLetter(true)
    setDownloadError('')
    setDownloadSuccess(false)

    try {
      const selectedRole = roles.find(r => r.id === existingUser.role_id)
      const selectedTenure = tenures.find(t => t.id === existingUser.tenure_id)

      if (!selectedRole || !selectedTenure) {
        throw new Error('Associated position or duration not found.')
      }

      await generateOfferLetter({
        candidateName: `${existingUser.first_name} ${existingUser.last_name}`.trim(),
        roleCode: selectedRole.code,
        tenureMonths: selectedTenure.months,
        roleName: selectedRole.name,
        tenureLabel: selectedTenure.label,
        generatedDate: formatDate(existingUser.created_at),
        userId: existingUser.id
      })

      setDownloadSuccess(true)
    } catch (err: any) {
      setDownloadError(err.message || 'Failed to download offer letter. Please try again.')
    } finally {
      setDownloadingLetter(false)
    }
  }

  const isFormComplete = 
    formData.first_name.trim() !== '' &&
    formData.last_name.trim() !== '' &&
    formData.father_name.trim() !== '' &&
    formData.college_name.trim() !== '' &&
    formData.address.trim() !== '' &&
    formData.email.trim() !== '' &&
    formData.phone.trim() !== '' &&
    formData.role_id !== '' &&
    formData.tenure_id !== '' &&
    formData.aadhar_front !== null &&
    formData.aadhar_back !== null &&
    formData.photo !== null &&
    formData.college_id !== null &&
    formData.marksheet_12th !== null;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target
    setFormData(prev => {
      const next = {
        ...prev,
        [name]: value
      }

      if (name === 'role_id') {
        return {
          ...next,
          tenure_id: ''
        }
      }

      return next
    })

    // Update available tenures when role changes
    if (name === 'role_id') {
      const selectedRole = roles.find(role => role.id === value)
      if (selectedRole) {
        const availableMonths = getAvailableTenuresForRole(selectedRole.code)
        const filteredTenures = tenures.filter(tenure => availableMonths.includes(tenure.months))
        setAvailableTenures(filteredTenures)
      } else {
        setAvailableTenures([])
      }
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, files } = e.target
    if (files && files[0]) {
      const file = files[0]

      // Validate file
      const validation = ServerFileUpload.validateFile(file)
      if (!validation.valid) {
        const message = validation.error || 'Invalid file'
        e.target.value = ''
        setFormData(prev => ({
          ...prev,
          [name]: null
        }))
        setFileErrors(prev => ({
          ...prev,
          [name]: message
        }))
        setError(message)
        return
      }

      setFormData(prev => ({
        ...prev,
        [name]: file
      }))
      setFileErrors(prev => {
        const next = { ...prev }
        delete next[name]
        return next
      })
      setError('') // Clear any previous errors
    } else {
      setFormData(prev => ({
        ...prev,
        [name]: null
      }))
      setFileErrors(prev => {
        const next = { ...prev }
        delete next[name]
        return next
      })
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (loading || success) return

    if (!isFormComplete) {
      setError('Please complete every required field and upload all required documents.')
      return
    }

    const validation = validateApplicationForm({
      first_name: formData.first_name.trim(),
      last_name: formData.last_name.trim(),
      father_name: formData.father_name.trim(),
      college_name: formData.college_name.trim(),
      address: formData.address.trim(),
      email: formData.email.trim().toLowerCase(),
      phone: formData.phone.trim(),
      role_id: formData.role_id,
      tenure_id: formData.tenure_id,
    })

    if (!validation.success) {
      setError(validation.errors[0]?.message || 'Please check the application details.')
      return
    }

    const selectedRole = roles.find(r => r.id === formData.role_id)
    const selectedTenure = tenures.find(t => t.id === formData.tenure_id)
    const allowedTenures = selectedRole ? getAvailableTenuresForRole(selectedRole.code) : []

    if (!selectedRole || !selectedTenure || !allowedTenures.includes(selectedTenure.months)) {
      setError('Please select a valid position and duration combination.')
      return
    }

    setLoading(true)

    try {
      // Use the stable session ID — retries will overwrite the same files
      const tempUserId = formSessionId.current

      // Upload files to Supabase Storage
      const fileUploads = [
        { file: formData.aadhar_front, folder: 'aadhar_front', key: 'aadhar_front_url' },
        { file: formData.aadhar_back, folder: 'aadhar_back', key: 'aadhar_back_url' },
        { file: formData.photo, folder: 'photos', key: 'photo_url' },
        { file: formData.college_id, folder: 'college_ids', key: 'college_id_url' },
        { file: formData.marksheet_12th, folder: 'marksheets', key: 'marksheet_12th_url' },
      ]

      const fileUrls: { [key: string]: string | null } = {}

      setUploadProgress(prev => ({
        ...prev,
        ...Object.fromEntries(fileUploads.map(u => [u.key, !!u.file]))
      }))

      await Promise.all(
        fileUploads.map(async (upload) => {
          if (!upload.file) {
            fileUrls[upload.key] = null
            return
          }

          try {
            const result = await ServerFileUpload.uploadFile(
              upload.file,
              upload.folder,
              tempUserId,
              formData.phone.trim()
            )

            if (result.error) {
              throw new Error(result.error)
            }

            fileUrls[upload.key] = result.url
          } catch (e: any) {
            throw new Error(`Failed to upload ${upload.folder}: ${e?.message || 'Upload failed'}`)
          } finally {
            setUploadProgress(prev => ({ ...prev, [upload.key]: false }))
          }
        })
      )

      // Prepare data for database
      const submitData = {
        first_name: formData.first_name.trim(),
        last_name: formData.last_name.trim(),
        father_name: formData.father_name.trim(),
        college_name: formData.college_name.trim(),
        address: formData.address.trim(),
        email: formData.email.trim().toLowerCase(),
        phone: formData.phone.trim(),
        role_id: formData.role_id,
        tenure_id: formData.tenure_id,
        status: 'pending',
        ...fileUrls
      }

      // Check if user already exists with this email
      const { data: existingUsers, error: checkError } = await supabase
        .from('users')
        .select('*')
        .eq('email', formData.email.trim().toLowerCase())

      if (checkError) {
        throw new Error(checkError.message || 'Failed to verify existing application status.')
      }

      let newUser

      if (existingUsers && existingUsers.length > 0) {
        // User already exists (e.g., previous try inserted the data but failed to generate the PDF).
        // Reuse the existing record to generate/regenerate the offer letter.
        newUser = existingUsers[0]
      } else {
        // Insert new user into database
        const { data: newUsers, error: insertError } = await supabase
          .from('users')
          .insert([submitData])
          .select()

        if (insertError) {
          throw new Error(insertError.message || 'An error occurred while saving your details.')
        }

        if (!newUsers || newUsers.length === 0) {
          throw new Error('Application submitted but failed to retrieve reference ID')
        }

        newUser = newUsers[0]
      }

      // Generate Offer Letter immediately using selected Role & Tenure
      await generateOfferLetter({
        candidateName: `${formData.first_name} ${formData.last_name}`.trim(),
        roleCode: selectedRole.code,
        tenureMonths: selectedTenure.months,
        roleName: selectedRole.name,
        tenureLabel: selectedTenure.label,
        generatedDate: formatDate(newUser.created_at),
        userId: newUser.id
      })

      setSuccess(true)
      setTimeout(() => {
        if (onClose) onClose()
      }, 2000)
    } catch (err: any) {
      setError(err.message || 'An error occurred while submitting your application')
    } finally {
      setLoading(false)
      setUploadProgress({})
    }
  }

  const handleOverlayClick = (e: React.MouseEvent) => {
    if (inline) return
    if (e.target === e.currentTarget && onClose) {
      onClose()
    }
  }

  return (
    <div className={inline ? "w-full" : "modal-overlay"} onClick={handleOverlayClick}>
      <div className={inline ? "w-full max-w-3xl mx-auto p-4 md:p-8" : "glass-card w-full max-w-lg md:max-w-2xl max-h-[90vh] overflow-y-auto p-4 md:p-8 relative rounded-2xl"}>

        {/* Close Button */}
        {!inline && (
          <button
            onClick={onClose}
            className="absolute top-4 md:top-6 right-4 md:right-6 text-slate-400 hover:text-[#93cfe2] transition-colors duration-300"
          >
            <X className="w-6 h-6" />
          </button>
        )}

        {showEmailCheckModal ? (
          <div className="py-2">
            <div className="text-center mb-6">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-[#93cfe2]/10 text-[#93cfe2] mb-3">
                <Mail className="w-6 h-6" />
              </div>
              <h2 className="text-2xl font-bold text-white mb-1">Verify Your Email</h2>
              <p className="text-slate-400 text-sm font-light">
                Please enter your email to check for any existing applications or letters.
              </p>
            </div>

            {checkError && (
              <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4 mb-6 flex items-center">
                <AlertCircle className="w-5 h-5 text-red-400 mr-3 flex-shrink-0" />
                <span className="text-red-400 text-sm">{checkError}</span>
              </div>
            )}

            {!existingUser ? (
              <form onSubmit={handleEmailCheck} className="space-y-4">
                <div>
                  <label className="block text-slate-200 text-sm font-medium mb-1.5">Email Address</label>
                  <input
                    type="email"
                    value={checkEmail}
                    onChange={(e) => setCheckEmail(e.target.value)}
                    required
                    className="input-field w-full"
                    placeholder="professional@email.com"
                  />
                </div>

                <button
                  type="submit"
                  disabled={checkLoading}
                  className="w-full btn-primary py-3 px-6 flex items-center justify-center rounded-xl space-x-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {checkLoading ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>Checking database...</span>
                    </>
                  ) : (
                    <span>Continue</span>
                  )}
                </button>
              </form>
            ) : (
              <div className="space-y-5 text-center">
                <div className="bg-[#93cfe2]/10 border border-[#93cfe2]/20 rounded-2xl p-5 text-left space-y-3">
                  <div className="flex items-center space-x-2.5 text-[#93cfe2] font-semibold">
                    <CheckCircle className="w-5 h-5" />
                    <span>Application Found!</span>
                  </div>
                  <div className="text-sm text-slate-300 space-y-1.5 pt-1">
                    <p><strong>Name:</strong> {existingUser.first_name} {existingUser.last_name}</p>
                    <p><strong>Email:</strong> {existingUser.email}</p>
                    <p><strong>Status:</strong> <span className="capitalize px-2 py-0.5 rounded-full text-xs font-semibold bg-[#93cfe2]/20 text-[#93cfe2]">{existingUser.status}</span></p>
                  </div>
                </div>

                {downloadError && (
                  <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4 flex items-center text-left">
                    <AlertCircle className="w-5 h-5 text-red-400 mr-3 flex-shrink-0" />
                    <span className="text-red-400 text-sm">{downloadError}</span>
                  </div>
                )}

                {downloadSuccess && (
                  <div className="bg-green-500/10 border border-green-500/20 rounded-xl p-4 flex items-center text-left">
                    <CheckCircle className="w-5 h-5 text-green-400 mr-3 flex-shrink-0" />
                    <span className="text-green-400 text-sm">Offer letter downloaded successfully!</span>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <button
                    onClick={handleDownloadExistingOffer}
                    disabled={downloadingLetter}
                    className="flex-1 btn-primary py-3 px-6 flex items-center justify-center rounded-xl space-x-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {downloadingLetter ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        <span>Generating PDF...</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-5 h-5" />
                        <span>Download Offer Letter</span>
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => {
                      setExistingUser(null)
                      setCheckEmail('')
                      setCheckError('')
                      setDownloadError('')
                      setDownloadSuccess(false)
                    }}
                    className="py-3 px-6 rounded-xl text-sm font-medium border border-slate-600 text-slate-300 hover:bg-slate-700/50 transition-colors"
                  >
                    Check Another Email
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Header */}
            <div className="text-center mb-8">
              <h2 className="text-3xl font-bold text-gradient mb-2">Join Zyntiq</h2>
              <p className="text-slate-400">Submit your application</p>
            </div>

            {/* Success Message */}
            {success && (
              <div className="bg-green-500/10 border border-green-500/20 rounded-xl p-4 mb-6 flex items-center">
                <CheckCircle className="w-5 h-5 text-green-400 mr-3" />
                <span className="text-green-400">Application submitted successfully! Our HR team will contact you shortly.</span>
              </div>
            )}

            {/* Error Message */}
            {error && (
              <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4 mb-6 flex items-center">
                <AlertCircle className="w-5 h-5 text-red-400 mr-3" />
                <span className="text-red-400">{error}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-6">

              {/* Name Fields */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-200 font-medium mb-2">First Name</label>
                  <input
                    type="text"
                    name="first_name"
                    value={formData.first_name}
                    onChange={handleChange}
                    required
                    className="input-field w-full"
                    placeholder="Enter first name"
                  />
                </div>
                <div>
                  <label className="block text-slate-200 font-medium mb-2">Last Name</label>
                  <input
                    type="text"
                    name="last_name"
                    value={formData.last_name}
                    onChange={handleChange}
                    required
                    className="input-field w-full"
                    placeholder="Enter last name"
                  />
                </div>
              </div>

              {/* Parent Name */}
              <div>
                <label className="block text-slate-200 font-medium mb-2">{"Father's Name"}</label>
                <input
                  type="text"
                  name="father_name"
                  value={formData.father_name}
                  onChange={handleChange}
                  required
                  className="input-field w-full"
                  placeholder="Father's name"
                />
              </div>

              {/* Contact Information */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-200 font-medium mb-2">Email Address</label>
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    required
                    className="input-field w-full opacity-60 cursor-not-allowed"
                    placeholder="professional@email.com"
                    disabled
                  />
                </div>
                <div>
                  <label className="block text-slate-200 font-medium mb-2">Phone Number</label>
                  <input
                    type="tel"
                    name="phone"
                    value={formData.phone}
                    onChange={handleChange}
                    required
                    className="input-field w-full"
                    placeholder="Contact number"
                  />
                </div>
              </div>

              {/* College / University */}
              <div>
                <label className="block text-slate-200 font-medium mb-2">College / University</label>
                <input
                  type="text"
                  name="college_name"
                  value={formData.college_name}
                  onChange={handleChange}
                  required
                  className="input-field w-full"
                  placeholder="Enter college or university name"
                />
              </div>

              {/* Address */}
              <div>
                <label className="block text-slate-200 font-medium mb-2">Address</label>
                <textarea
                  name="address"
                  value={formData.address}
                  onChange={handleChange}
                  required
                  rows={3}
                  className="input-field w-full"
                  placeholder="Enter full address"
                />
              </div>

              {/* Position and Duration */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-200 font-medium mb-2">Position</label>
                  <select
                    name="role_id"
                    value={formData.role_id}
                    onChange={handleChange}
                    required
                    className="input-field w-full"
                  >
                    <option value="">Select Position</option>
                    {roles.map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-200 font-medium mb-2">Duration</label>
                  <select
                    name="tenure_id"
                    value={formData.tenure_id}
                    onChange={handleChange}
                    required
                    disabled={!formData.role_id}
                    className="input-field w-full disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <option value="">
                      {!formData.role_id ? 'Select Role First' : 'Select Duration'}
                    </option>
                    {availableTenures.map((tenure) => (
                      <option key={tenure.id} value={tenure.id}>
                        {tenure.label}
                      </option>
                    ))}
                  </select>
                  {formData.role_id && availableTenures.length === 0 && (
                    <p className="text-xs text-amber-400 mt-1">No tenures available for selected role</p>
                  )}
                </div>
              </div>

              {/* Document Uploads */}
              <div className="space-y-4">
                <h3 className="text-lg font-semibold text-slate-200 border-b border-slate-600 pb-2">
                  Required Documents
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-slate-200 font-medium mb-2">
                      Aadhar Card (Front) <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="file"
                      name="aadhar_front"
                      onChange={handleFileChange}
                      accept="image/*"
                      required
                      className="w-full px-3 py-2 bg-slate-800/50 border border-slate-600 rounded-lg text-slate-300 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-[#93cfe2] file:text-slate-900 hover:file:bg-[#7ec5db] transition-colors"
                    />
                    <p className="text-xs text-slate-400 mt-1">Upload a clear image (JPG/PNG)</p>
                    {fileErrors.aadhar_front && (
                      <p className="text-xs text-red-400 mt-1">{fileErrors.aadhar_front}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-slate-200 font-medium mb-2">
                      Aadhar Card (Back) <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="file"
                      name="aadhar_back"
                      onChange={handleFileChange}
                      accept="image/*"
                      required
                      className="w-full px-3 py-2 bg-slate-800/50 border border-slate-600 rounded-lg text-slate-300 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-[#93cfe2] file:text-slate-900 hover:file:bg-[#7ec5db] transition-colors"
                    />
                    <p className="text-xs text-slate-400 mt-1">Upload a clear image (JPG/PNG)</p>
                    {fileErrors.aadhar_back && (
                      <p className="text-xs text-red-400 mt-1">{fileErrors.aadhar_back}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-slate-200 font-medium mb-2">
                      Candidate Photo <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="file"
                      name="photo"
                      onChange={handleFileChange}
                      accept="image/*"
                      required
                      className="w-full px-3 py-2 bg-slate-800/50 border border-slate-600 rounded-lg text-slate-300 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-[#93cfe2] file:text-slate-900 hover:file:bg-[#7ec5db] transition-colors"
                    />
                    <p className="text-xs text-slate-400 mt-1">Passport size photo (JPG/PNG)</p>
                    {fileErrors.photo && (
                      <p className="text-xs text-red-400 mt-1">{fileErrors.photo}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-slate-200 font-medium mb-2">
                      College ID Card <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="file"
                      name="college_id"
                      onChange={handleFileChange}
                      accept="image/*"
                      required
                      className="w-full px-3 py-2 bg-slate-800/50 border border-slate-600 rounded-lg text-slate-300 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-[#93cfe2] file:text-slate-900 hover:file:bg-[#7ec5db] transition-colors"
                    />
                    <p className="text-xs text-slate-400 mt-1">Student ID card image (JPG/PNG)</p>
                    {fileErrors.college_id && (
                      <p className="text-xs text-red-400 mt-1">{fileErrors.college_id}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-slate-200 font-medium mb-2">
                      12th Marksheet <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="file"
                      name="marksheet_12th"
                      onChange={handleFileChange}
                      accept="image/*"
                      required
                      className="w-full px-3 py-2 bg-slate-800/50 border border-slate-600 rounded-lg text-slate-300 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-[#93cfe2] file:text-slate-900 hover:file:bg-[#7ec5db] transition-colors"
                    />
                    <p className="text-xs text-slate-400 mt-1">Class 12 certificate image (JPG/PNG)</p>
                    {fileErrors.marksheet_12th && (
                      <p className="text-xs text-red-400 mt-1">{fileErrors.marksheet_12th}</p>
                    )}
                  </div>
                </div>
              </div>

              {!isFormComplete && (
                <p className="text-xs text-slate-400 text-center">
                  Complete all required fields and upload all 5 valid documents to enable submission.
                </p>
              )}

              {/* Submit Button */}
              <button
                type="submit"
                disabled={!isFormComplete || loading || success}
                className={`${loading ? 'btn-loading-shimmer cursor-wait' : (!isFormComplete || success) ? 'btn-disabled' : 'btn-primary'} w-full text-lg py-4 flex items-center justify-center space-x-3`}
                aria-live="polite"
                aria-busy={loading}
              >
                {loading ? (
                  <>
                    <div className="loading-spinner" aria-hidden="true"></div>
                    <span className="font-medium tracking-wide">Generating offer...</span>
                  </>
                ) : success ? (
                  <>
                    <CheckCircle className="w-5 h-5" />
                    <span>Submitted Successfully</span>
                  </>
                ) : (
                  <>
                    <Send className="w-5 h-5" />
                    <span>Get Offer Letter</span>
                  </>
                )}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
