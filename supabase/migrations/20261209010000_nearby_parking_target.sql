-- 장소 화면의 "주변 주차" 버튼(지도 앱 근처 주차 검색) 분석 대상. 모르는 대상은 묶음째 거절되므로 먼저 등록한다.
insert into private.behavior_targets(id) values ('discovery.parking') on conflict do nothing;
