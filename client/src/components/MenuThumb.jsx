import { useState } from 'react';

// 메뉴 사진 (모든 메뉴가 똑같은 정사각형 크기로 보이게 함)
//  size: 'lg' 손님 메뉴판 / 'md' 현장 주문 버튼 / 'sm' 품절 관리·결산표
//  사진이 없거나 못 불러오면 이모지로 대신 표시
export default function MenuThumb({ menu, size = 'lg' }) {
  const [broken, setBroken] = useState(false);
  const showImage = menu.imageUrl && !broken;
  return (
    <div className={`thumb thumb-${size}`} aria-hidden>
      {showImage ? (
        <img src={menu.imageUrl} alt="" loading="lazy" onError={() => setBroken(true)} />
      ) : (
        <span className="thumb-emoji">{menu.emoji || '🍽️'}</span>
      )}
    </div>
  );
}
