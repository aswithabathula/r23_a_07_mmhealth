import { useEffect, useState } from "react";
import { fetchImageUrl } from "../api";

export function AuthImage({ path, token, alt, className = "", caption }) {
  const [src, setSrc] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!path || !token) return;
    let active = true;
    setSrc(null);
    setError(false);

    fetchImageUrl(path, token)
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => {
        if (active) setError(true);
      });

    return () => {
      active = false;
    };
  }, [path, token]);

  return (
    <figure className={`auth-image ${className}`}>
      {src ? (
        <img src={src} alt={alt} />
      ) : error ? (
        <div className="auth-image-placeholder error">Image unavailable</div>
      ) : (
        <div className="auth-image-placeholder loading">
          <span className="spinner spinner-sm" />
          <span>Loading image…</span>
        </div>
      )}
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
