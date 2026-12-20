BEGIN;
INSERT INTO members(id,auth_subject,handle) VALUES ('an','local:an','anna'),('linh','local:linh','linh'),('minh','local:minh','minh') ON CONFLICT DO NOTHING;
INSERT INTO markets SELECT id,'sandbox',id,q,'',4102444800000,'open' FROM (VALUES
 ('tech','Will the next pocket AI device ship before June?'),
 ('space','Will a private lunar mission launch this quarter?'),
 ('sport','Will the home team win the summer final?')) AS m(id,q) ON CONFLICT DO NOTHING;
INSERT INTO quotes(market,yes) VALUES ('tech',58),('space',35),('sport',64) ON CONFLICT DO NOTHING;
INSERT INTO strategies VALUES
 ('launch','linh','Launch Watch','Track hardware releases and shipping milestones.',100,'active'),
 ('orbit','minh','Beyond Earth','Follow launch windows and mission updates.',100,'active') ON CONFLICT DO NOTHING;
INSERT INTO posts VALUES
 ('first','linh','launch','tech','NO','Preorders are open, but delivery dates are missing. I’ll change my view when the first shipment is confirmed.',null,extract(epoch from now())*1000-1200000,null),
 ('second','minh','orbit','space','YES','The final rehearsal is complete. Weather is the next thing I’m watching.',null,extract(epoch from now())*1000-2800000,null),
 ('third','minh',null,'tech','YES','The first batch could go to early testers. Does the contract require a full retail launch?',null,extract(epoch from now())*1000-3000000,null)
 ON CONFLICT DO NOTHING;
UPDATE quotes SET topic=case market when 'sport' then 'Sports' when 'space' then 'Science' else 'Technology' end WHERE topic IS NULL;
UPDATE members SET paper_credit=100000 WHERE auth_subject LIKE 'local:%';
COMMIT;
