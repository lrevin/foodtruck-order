import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

// 손님용 주문 페이지 QR 코드 (인쇄해서 트럭에 붙이기)
export default function QrModal({ storeName, onClose }) {
  const url = `${window.location.origin}/`;
  const [dataUrl, setDataUrl] = useState('');

  useEffect(() => {
    QRCode.toDataURL(url, { width: 480, margin: 1, color: { dark: '#1f1b16', light: '#ffffff' } })
      .then(setDataUrl)
      .catch(() => setDataUrl(''));
  }, [url]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal qr-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="qr-print-area">
          <h2>📱 휴대폰으로 주문하세요</h2>
          <p className="qr-store">{storeName}</p>
          {dataUrl ? <img src={dataUrl} alt="손님 주문 페이지 QR 코드" /> : <p>QR 만드는 중…</p>}
          <p className="qr-url">{url}</p>
          <p className="qr-guide">카메라로 찍기 → 메뉴 담기 → 주문번호 받기 → 트럭에서 결제</p>
        </div>
        <div className="modal-actions no-print">
          <button className="btn btn-ghost" onClick={onClose}>닫기</button>
          <button className="btn btn-dark" onClick={() => window.print()}>인쇄하기</button>
        </div>
      </div>
    </div>
  );
}
