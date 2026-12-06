import React from 'react'
import { Routes, Route } from 'react-router-dom'
import './CMS.scss'
import App from './App'
import ArticlesPage from './pages/ArticlesPage/ArticlesPage'
import { CreateArticlePage } from './pages/CreateArticlePage/CreateArticlePage'
import { ArticlePage } from './pages/ArticlePage/ArticlePage'
import { AuthProvider } from './context/AuthProvider'
import { Menu } from './components/Menu/Menu'
import { LoginPage } from './pages/LoginPage/LoginPage'
import { UserMePage } from './pages/UserMePage/UserMePage'
import { RegisterPage } from './pages/RegisterPage/RegisterPage'
import { getApiBaseUrl } from '../apiConfig'
// https://bitbucket.org/010001/jr/src/main/24/Tutorial08-CMS-FE/src/
const CMS = () => {
  const apiBase = getApiBaseUrl();
  return (
    <AuthProvider>
      <div className="cms-app-container">
        <div style={{ padding: '8px 14px', fontSize: 13, background: apiBase ? '#dff0e8' : '#fdf0d5', color: '#121613', borderBottom: '1px solid #dddcd2' }}>
          {apiBase ? `Connected to backend: ${apiBase}` : 'Static GitHub Pages Preview — pass ?api=https://<nodejs-cloud-run-url> or configure VITE_API_BASE_URL for live auth & articles.'}
        </div>
        <Menu />
        <Routes>
          <Route path="/" element={<LoginPage />} />
          <Route path="/user-me" element={<UserMePage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/articles" element={<ArticlesPage />} />
          <Route path="/create-articles" element={<CreateArticlePage />} />
          <Route path="/articles/:id" element={<ArticlePage />} />
        </Routes>
      </div>
    </AuthProvider>
  )
}

export default CMS