BEGIN;

-- 1. Add the electrical product shelf categories to the electrical industry pack.
--    One row per shelf so catalogueCategoriesForPack offers them. These are the same
--    names as the subcategory prefixes already on the 166 imported products, so an
--    item moved to a shelf keeps its subcategory ("Circuit Protection - MCB Single Pole").
INSERT INTO "IndustryPackItem" (id, "packId", name, category, kind, unit, "defaultPrice", description, source, "sortOrder")
SELECT 'elec_shelf_' || v.slug, 'cmx30uez9000gk0en9ocko7pu', v.name, v.name, 'PRODUCT', 'item', 0, v.description, 'SYSTEM', v.ord
FROM (VALUES
  (5,  'Cables & Wiring',            'cables-wiring',            'Twin & earth, single core, and flexible cables, in their sizes and lengths.'),
  (6,  'Circuit Protection',         'circuit-protection',       'MCBs, MCCBs, RCDs, fuses, and breaker accessories.'),
  (7,  'Switches & Sockets',         'switches-sockets',         'Light switches, sockets, cooker and USB units, and dimmers.'),
  (8,  'Lighting',                   'lighting',                 'LED bulbs and tubes, fittings, floodlights, and lighting controls.'),
  (9,  'Distribution Boards',        'distribution-boards',      'Consumer units, distribution boards, and their accessories.'),
  (10, 'Fans & Heating',             'fans-heating',             'Ceiling, wall, and exhaust fans, water heaters, and heaters.'),
  (11, 'Conduit & Trunking',         'conduit-trunking',         'PVC and flexible conduit, trunking, and their accessories.'),
  (12, 'Extensions & Adaptors',      'extensions-adaptors',      'Extension leads, multi-adaptors, and travel adaptors.'),
  (13, 'Industrial Plugs & Sockets', 'industrial-plugs-sockets', 'Industrial plugs, sockets, and connectors.'),
  (14, 'Switchgear',                 'switchgear',               'Changeover switches, isolators, and panel switchgear.'),
  (15, 'Motor Control',              'motor-control',            'Starters, contactors, overloads, and motor control gear.')
) AS v(ord, name, slug, description)
WHERE NOT EXISTS (
  SELECT 1 FROM "IndustryPackItem" i WHERE i."packId" = 'cmx30uez9000gk0en9ocko7pu' AND lower(i.category) = lower(v.name)
);

-- 2. Reclassify Multipurpose Electricals imports (166 rows, currently all "Materials")
--    onto the shelf matching the prefix of their subcategory. The starter
--    "Electrical parts and fittings" (no subcategory) stays where it is.
UPDATE "ServiceItem" s
SET category = CASE split_part(s.subcategory, ' - ', 1)
  WHEN 'Cables' THEN 'Cables & Wiring'
  WHEN 'Circuit Protection' THEN 'Circuit Protection'
  WHEN 'Switches & Sockets' THEN 'Switches & Sockets'
  WHEN 'Lighting' THEN 'Lighting'
  WHEN 'Distribution' THEN 'Distribution Boards'
  WHEN 'Fans & Heating' THEN 'Fans & Heating'
  WHEN 'Conduit & Trunking' THEN 'Conduit & Trunking'
  WHEN 'Extensions & Adaptors' THEN 'Extensions & Adaptors'
  WHEN 'Industrial Plugs & Sockets' THEN 'Industrial Plugs & Sockets'
  WHEN 'Switchgear' THEN 'Switchgear'
  WHEN 'Motor Control' THEN 'Motor Control'
END
WHERE s."organisationId" = 'cmxpxe9cf0135aruvtosonn36'
  AND s.category = 'Materials'
  AND s."isStarter" = false
  AND s.subcategory IS NOT NULL
  AND s.subcategory <> ''
  AND split_part(s.subcategory, ' - ', 1) IN ('Cables','Circuit Protection','Switches & Sockets','Lighting','Distribution','Fans & Heating','Conduit & Trunking','Extensions & Adaptors','Industrial Plugs & Sockets','Switchgear','Motor Control');

COMMIT;
