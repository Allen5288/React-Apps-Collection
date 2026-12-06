import './ImageUpload.scss'
import ImageUploadComp from './components/ImageUpload'

import React from 'react'
import { getApiBaseUrl } from '../apiConfig'

const ImageUpload = () => {
  const apiBase = getApiBaseUrl();
  return (
    <div id="image-upload">
      <div style={{ padding: '8px 14px', marginBottom: 12, borderRadius: 8, fontSize: 13, background: apiBase ? '#dff0e8' : '#fdf0d5', color: '#121613', border: '1px solid #dddcd2' }}>
        {apiBase ? `Connected to upload API: ${apiBase}` : 'Browser Sandbox Mode — selects & previews your image locally (connect VITE_API_BASE_URL or ?api= for server upload).'}
      </div>
      <ImageUploadComp />
    </div>
  )
}

export default ImageUpload