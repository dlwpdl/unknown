import './business.css';
import { useInteractionFeedback } from '@/lib/interaction-feedback';
import { publicSettlementMeta } from '@/lib/public-seo';
import { SETTLEMENT_FAQ, SETTLEMENT_FIRST } from './metadata';

const CITY_GUIDES = [['vancouver', '밴쿠버', 'BC', 'MSP 의료보험, ICBC 면허 교환, 렌트 규칙'], ['toronto', '토론토', '온타리오', 'OHIP 의료보험, 면허 교환'],
  ['montreal', '몬트리올', '퀘벡', 'RAMQ 의료보험, SAAQ 면허, 퀘벡 정착 지원·프랑스어 수업']] as const;

export default function PublicSettlement() {
  const { play } = useInteractionFeedback();
  const tap = () => play('selection');
  const source = (url: string, name: string) => <span key={url} className="biz-note" style={{ display: 'block', marginTop: 4 }}>출처: <a href={url} rel="noopener" onClick={tap}>{name}</a></span>;
  return <div className="biz" lang="ko">
    <main className="biz-main">
      <nav aria-label="경로" className="biz-kicker"><a href="/" onClick={tap}>글링</a> › 캐나다 정착</nav>
      <h1>{publicSettlementMeta.heading}</h1>
      <p className="biz-lede">캐나다에 막 도착했을 때 챙길 것을 정부 공식 페이지 기준으로 모았어요. 의료보험과 운전면허는 주마다 제도가 달라서 도시별 가이드에 따로 정리했고, 여기에는 어느 주에 살든 똑같이 해당하는 것만 담았어요.</p>
      <section aria-labelledby="st-city"><h2 id="st-city">사는 도시부터 고르세요</h2>
        <ul className="biz-examples">{CITY_GUIDES.map(([id, name, province, what]) => <li key={id}><a href={`/${id}/settlement`} onClick={tap}><strong>{name} 정착 가이드</strong><span>{province} · {what}</span></a></li>)}</ul>
      </section>
      <section aria-labelledby="st-first"><h2 id="st-first">어느 주에 살든 먼저 챙길 것</h2>
        <ol style={{ margin: 0, paddingLeft: 22, display: 'grid', gap: 14 }}>{SETTLEMENT_FIRST.map(item => <li key={item.name}><strong>{item.name}</strong><br />{item.text}{source(item.url, item.source)}</li>)}</ol>
        <p className="biz-note" style={{ marginTop: 10 }}>확인 날짜 {publicSettlementMeta.checked}</p>
      </section>
      <section aria-labelledby="st-more"><h2 id="st-more">더 찾아볼 곳</h2>
        <p style={{ margin: 0 }}>IRCC가 일자리, 집, 의료, 법과 정부 이야기까지 정착 정보를 한데 묶어 둔 페이지가 있어요.</p>
        {source('https://www.canada.ca/en/immigration-refugees-citizenship/services/new-immigrants.html', 'IRCC · Settling in Canada')}
      </section>
      <section aria-labelledby="st-before"><h2 id="st-before">아직 캐나다에 오기 전이라면</h2>
        <p style={{ margin: 0 }}>영주권, 학업 허가, 워킹홀리데이, 배우자 초청은 <a href="/immigration" onClick={tap}>캐나다 이민·유학·배우자 비자 길잡이</a>에 공식 페이지를 따로 모아 뒀어요.</p>
      </section>
      <section aria-labelledby="st-faq"><h2 id="st-faq">자주 묻는 질문</h2>
        {SETTLEMENT_FAQ.map(item => <div key={item.question} style={{ marginTop: 16 }}><h3>{item.question}</h3><p style={{ margin: 0 }}>{item.answer}</p>{item.sources.map(([url, name]) => source(url, name))}</div>)}
      </section>
      <p className="biz-note" style={{ marginTop: 40 }}>확인 날짜 {publicSettlementMeta.checked}. 정부 정책은 바뀔 수 있어요. 신청하기 전에 공식 페이지에서 한 번 더 확인하세요. 법률·이민 상담이 아니에요.</p>
      <p className="biz-footer"><a href="/" onClick={tap}>글링 공개 게시판</a> · <a href="/immigration" onClick={tap}>이민·유학 길잡이</a> · <a href="/faq" onClick={tap}>자주 묻는 질문</a></p>
    </main>
  </div>;
}
