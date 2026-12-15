import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AdminHeader from '../../components/AdminHeader.jsx';
import MenuThumb from '../../components/MenuThumb.jsx';
import ReceiptsView from '../../components/ReceiptsView.jsx';
import TopMenus from '../../components/TopMenus.jsx';
import { api } from '../../lib/api.js';
import { dateText, timeText, won } from '../../lib/format.js';

// 운영자 - 영업 결산 (메뉴별 판매 수량/금액, 총 판매량, 총 매출)
//  제목 옆 [결산 | 영수증 내역] 으로 영수증 내역(최근 7일, 초 단위 시각)과 왔다 갔다 할 수 있음
export default function SalesReportPage({ onLogout }) {
  const [params, setParams] = useSearchParams();
  const [days, setDays] = useState(null);
  const [report, setReport] = useState(null);
  const [storeName, setStoreName] = useState('');
  const [error, setError] = useState('');

  const view = params.get('view') === 'receipts' ? 'receipts' : 'summary';
  const selectedId = Number(params.get('dayId')) || days?.[0]?.id || null;

  const switchView = (next) => {
    const nextParams = {};
    if (next === 'receipts') nextParams.view = 'receipts';
    else if (params.get('dayId')) nextParams.dayId = params.get('dayId');
    setParams(nextParams);
  };

  useEffect(() => {
    api('/store').then((s) => setStoreName(s.name)).catch(() => {});
    api('/admin/business-days', { admin: true })
      .then(setDays)
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    setReport(null);
    api(`/admin/sales/${selectedId}`, { admin: true })
      .then((r) => {
        setReport(r);
        setError('');
      })
      .catch((e) => setError(e.message));
  }, [selectedId]);

  const dayLabel = (d) =>
    `${dateText(d.openedAt)} ${timeText(d.openedAt)} ~ ${d.closedAt ? timeText(d.closedAt) : '영업 중'}`;

  const maxAmount = Math.max(1, ...(report?.perMenu.map((m) => m.amount) || [1]));

  return (
    <div className="a-app">
      <AdminHeader storeName={storeName} onLogout={onLogout}>
        <button className="btn btn-ghost-light btn-sm" onClick={() => window.print()} disabled={view === 'summary' && !report}>
          인쇄 / PDF
        </button>
      </AdminHeader>

      <div className={`s-page ${view === 'summary' ? 'with-aside' : ''}`}>
        <div className="s-main">
        <div className="s-top">
          <div>
            <div className="s-title-row">
              <h1>영업 결산</h1>
              <div className="s-views" role="tablist" aria-label="결산 보기 방식">
                <button role="tab" aria-selected={view === 'summary'} className={view === 'summary' ? 'active' : ''} onClick={() => switchView('summary')}>
                  결산
                </button>
                <button role="tab" aria-selected={view === 'receipts'} className={view === 'receipts' ? 'active' : ''} onClick={() => switchView('receipts')}>
                  영수증 내역
                </button>
              </div>
            </div>
            <p className="s-sub">
              {view === 'summary'
                ? '취소·환불된 주문은 빼고 계산해요.'
                : '최근 7일까지 볼 수 있어요. 줄을 누르면 영수증이 보이고, 거기서 환불할 수 있어요.'}
            </p>
          </div>
          {view === 'summary' && days && days.length > 0 && (
            <label className="s-select">
              <span>영업일 선택</span>
              <select
                value={selectedId || ''}
                onChange={(e) => setParams({ dayId: e.target.value })}
              >
                {days.map((d) => (
                  <option key={d.id} value={d.id}>{dayLabel(d)}</option>
                ))}
              </select>
            </label>
          )}
        </div>

        {view === 'receipts' ? (
          <ReceiptsView storeName={storeName} />
        ) : (
        <>
        {error && <p className="form-error">{error}</p>}

        {days && days.length === 0 && (
          <div className="a-closed">
            <h2>아직 영업 기록이 없어요</h2>
            <p>주문 관리 화면에서 <b>영업 시작</b>을 눌러 첫 영업을 시작해 보세요.</p>
            <Link className="btn btn-accent" to="/admin">주문 관리로 가기</Link>
          </div>
        )}

        {report && (
          <>
            <div className="s-day">
              <strong>{storeName}</strong> · {dayLabel(report.day)}
              {report.day.isOpen && <span className="s-live">영업 중 · 지금까지 집계</span>}
            </div>

            <div className="s-kpis">
              <div className="s-kpi s-kpi-main">
                <span>금일 총 매출</span>
                <strong>{won(report.totals.revenue)}</strong>
              </div>
              <div className="s-kpi">
                <span>총 판매 수량</span>
                <strong>{report.totals.quantity.toLocaleString('ko-KR')}개</strong>
              </div>
              <div className="s-kpi">
                <span>주문 건수</span>
                <strong>{report.totals.orders}건</strong>
                <small>모바일 {report.totals.mobileOrders} · 현장 {report.totals.onsiteOrders}</small>
              </div>
              <div className="s-kpi">
                <span>취소 · 환불</span>
                <strong>{report.totals.cancelledOrders + report.totals.refundedOrders}건</strong>
                <small>
                  취소 {report.totals.cancelledOrders}건 · 환불 {report.totals.refundedOrders}건
                  {report.totals.refundedOrders > 0 && ` (${won(report.totals.refundedAmount)})`}
                </small>
              </div>
            </div>

            <table className="s-table">
              <thead>
                <tr>
                  <th>메뉴</th>
                  <th className="num">현재 단가</th>
                  <th className="num">판매 수량</th>
                  <th className="num">판매 금액</th>
                  <th className="s-share-head">매출 비중</th>
                </tr>
              </thead>
              <tbody>
                {report.perMenu.map((m) => {
                  const share = report.totals.revenue ? (m.amount / report.totals.revenue) * 100 : 0;
                  return (
                    <tr key={m.menuId}>
                      <td>
                        <span className="s-menu-cell">
                          <MenuThumb menu={m} size="sm" />
                          {m.name}
                          {m.isDeleted && <small className="s-deleted">삭제된 메뉴</small>}
                        </span>
                      </td>
                      <td className="num">{won(m.price)}</td>
                      <td className="num"><b>{m.quantity.toLocaleString('ko-KR')}</b>개</td>
                      <td className="num"><b>{won(m.amount)}</b></td>
                      <td>
                        <div className="s-bar">
                          <div className="s-bar-fill" style={{ width: `${(m.amount / maxAmount) * 100}%` }} />
                          <span>{share.toFixed(1)}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td>합계</td>
                  <td />
                  <td className="num">{report.totals.quantity.toLocaleString('ko-KR')}개</td>
                  <td className="num">{won(report.totals.revenue)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>

            <div className="s-channels">
              <div>
                <span className="code-chip code-MOBILE">M</span> 모바일 주문
                <b>{report.totals.mobileOrders}건 · {won(report.totals.mobileRevenue)}</b>
              </div>
              <div>
                <span className="code-chip code-ONSITE">T</span> 현장 주문
                <b>{report.totals.onsiteOrders}건 · {won(report.totals.onsiteRevenue)}</b>
              </div>
            </div>

            {report.totals.unpaidOrders > 0 && (
              <p className="s-warning">
                ⚠️ 결제 확인이 안 된 주문 {report.totals.unpaidOrders}건({won(report.totals.unpaidAmount)})이 매출에 포함되어 있어요.
                실제 받은 돈과 맞는지 확인해 주세요.
              </p>
            )}
          </>
        )}
        </>
        )}
        </div>
        {view === 'summary' && <TopMenus />}
      </div>
    </div>
  );
}
