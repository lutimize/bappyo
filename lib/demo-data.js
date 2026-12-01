// 데모 모드(EATPL_DEMO=1) 전용 예시 데이터. 가게 이름·주소·수치는 모두 지어낸 값이며 실제 매장이 아니다.
// 링크는 잇플 홈(공개 주소)으로 보낸다.

const HOME = 'https://web.paybooc.ai/place/eatpl-home';

function item(merNm, merTpbuzNm, allSaleRnk, ccgSaleRnk, srtTime, endTime, extra = {}) {
  return {
    merNm,
    merAddr: '예시시 예시구 예시로 ' + (10 + merNm.length) + ' (예시동)',
    merTpno: '',
    merTpbuzNm,
    allSaleRnk,
    ccgSaleRnk,
    loclPrsnPpltYn: false,
    merUrl: HOME,
    srtTime,
    endTime,
    frnrVsitYn: false,
    empyVsitYn: false,
    hldyDwk: [],
    congestionDwk: '금',
    congestionTizn: '점심',
    vistCstmrRnkList: { rk01: '30대남성', rk02: '30대여성', rk03: '20대여성' },
    ...extra,
  };
}

export const DEMO_ITEMS = [
  item('예시 돼지국밥 본점', '찜/탕/찌개', 0.21, 1.4, '0930', '2140', { loclPrsnPpltYn: true, hldyDwk: ['일'] }),
  item('예시 숯불갈비', '고기구이', 0.37, 2.2, '1110', '2310', { empyVsitYn: true, congestionTizn: '저녁', congestionDwk: '금' }),
  item('예시 밀면집', '국수/면/만두', 0.52, 2.9, '1030', '2030', { hldyDwk: ['화'] }),
  item('예시 손칼국수', '국수/면/만두', 1.8, 6.5, '1100', '2000', { loclPrsnPpltYn: true }),
  item('예시 중화반점', '중국음식', 0.95, 4.1, '1100', '2130', { empyVsitYn: true }),
  item('예시 스시 카운터', '스시/초밥', 1.2, 5.3, '1130', '2200', { frnrVsitYn: true, vistCstmrRnkList: { rk01: '30대여성', rk02: '20대여성', rk03: '40대남성' } }),
  item('예시 분식당', '분식', 2.4, 8.8, '1000', '2100', { vistCstmrRnkList: { rk01: '20대여성', rk02: '10대여성', rk03: '20대남성' } }),
  item('예시 로스터리 카페', '카페', 0.66, 3.3, '0800', '2230', { frnrVsitYn: true }),
  item('예시 이자카야', '주점', 3.1, 9.7, '1730', '0140', { empyVsitYn: true, congestionTizn: '심야', congestionDwk: '토' }),
  item('예시 치킨호프', '치킨', 1.5, 5.9, '1600', '0100', { empyVsitYn: true, congestionTizn: '저녁' }),
];
