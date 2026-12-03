-- 実験場の詳細ランキングに、このゲームの表示情報を1件登録する。
-- ゲーム側の記録は整数cm。詳細ページでは100で割り、小数2桁のmとして表示する。
-- 公開の指示までは実験場の一覧・詳細で非公開。既存の登録内容は上書きしない。
begin;
lock table public.games in share row exclusive mode;
insert into public.games
  (game_slug, title, game_url, description, share_text, display_order,
   is_active, submission_mode, top_ranking_type, score_order, score_unit,
   score_scale, score_decimals, score_label, first_score_label, best_score_label, score_min)
select 'tsunawataru', 'ツナワタル', 'https://chameleonjp-lab.github.io/tsunawataru/',
       '一輪車で空の綱渡り。姿勢を戻しながら渡った距離を競います。', 'ツナワタル',
       coalesce(max(display_order), 0) + 1, false, 'verified', 'best', 'desc', 'm',
       100, 2, '渡った距離', '初回の距離', '自己ベスト', 0
from public.games
on conflict (game_slug) do nothing;
commit;
