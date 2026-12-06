import React from "react";
import { useLocation, Link } from "react-router-dom";
import "./AppHeader.css";

function AppHeader() {
  const location = useLocation();
  const isHome = location.pathname === "/" || location.pathname === "";

  return (
    <header className="app-header">
      <div className="app-header-content">
        <div className="app-header-left">
          <a
            href="https://allen5288.github.io/#work"
            className="header-pill"
          >
            ← Portfolio
          </a>
          {!isHome && (
            <Link to="/" className="header-pill header-pill-accent">
              ← All React Apps
            </Link>
          )}
        </div>

        <Link to="/" className="app-brand">
          <span className="app-mark">RX</span>
          <span className="app-brand-title">React Apps Collection</span>
        </Link>

        <div className="app-header-right">
          <a
            href="https://github.com/Allen5288/React-Apps-Collection"
            target="_blank"
            rel="noopener noreferrer"
            className="header-pill header-pill-dark"
          >
            GitHub Repo ↗
          </a>
        </div>
      </div>
    </header>
  );
}

export default AppHeader;
