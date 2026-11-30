INSERT INTO "IndustryPack" ("id", "slug", "name", "matchKeywords", "active", "sortOrder", "updatedAt")
VALUES
  ('phase5_pack_agriculture', 'agriculture', 'Agriculture / Agrovets', '["agriculture","agrovet","farm","farming","seeds","fertiliser","fertilizer","veterinary supplies"]'::jsonb, true, 16, CURRENT_TIMESTAMP),
  ('phase5_pack_office_supplies', 'office_supplies', 'Office / Institutional Supplies', '["office supplies","institutional supplies","office equipment","furniture","it equipment","school supplies"]'::jsonb, true, 17, CURRENT_TIMESTAMP),
  ('phase5_pack_medical_lab', 'medical_lab', 'Medical / Laboratory Equipment', '["medical equipment","laboratory","lab equipment","diagnostics","medical supplies"]'::jsonb, true, 18, CURRENT_TIMESTAMP),
  ('phase5_pack_industrial', 'industrial', 'Industrial / Manufacturing', '["industrial","manufacturing","mro","raw materials","machine shop"]'::jsonb, true, 19, CURRENT_TIMESTAMP),
  ('phase5_pack_education_tvet', 'education_tvet', 'Education / TVET', '["education","tvet","university","college","training materials","school uniforms"]'::jsonb, true, 20, CURRENT_TIMESTAMP),
  ('phase5_pack_professional_services', 'professional_services', 'Professional Services', '["professional services","legal","law firm","accounting","consulting","advisory"]'::jsonb, true, 21, CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;

INSERT INTO "IndustryPackItem" ("id", "packId", "name", "category", "subcategory", "kind", "unit", "defaultPrice", "description", "source", "sortOrder")
SELECT v."id", p."id", v."name", v."category", v."subcategory", v."kind", v."unit", 0, v."description", 'SYSTEM', v."sortOrder"
FROM (VALUES
  ('phase5_agri_01', 'agriculture', 'Maize seed', 'Seeds', 'Cereal seed', 'PRODUCT', 'kg', 'Seed quantity and variety as specified by the buyer.', 1),
  ('phase5_agri_02', 'agriculture', 'Bean seed', 'Seeds', 'Pulse seed', 'PRODUCT', 'kg', 'Bean variety and package size as specified.', 2),
  ('phase5_agri_03', 'agriculture', 'Vegetable seed', 'Seeds', 'Horticulture seed', 'PRODUCT', 'packet', 'Crop, variety, and packet size as specified.', 3),
  ('phase5_agri_04', 'agriculture', 'Compound fertiliser', 'Crop nutrition', 'Granular fertiliser', 'PRODUCT', 'bag', 'Fertiliser grade and bag weight as specified.', 4),
  ('phase5_agri_05', 'agriculture', 'Top-dressing fertiliser', 'Crop nutrition', 'Nitrogen fertiliser', 'PRODUCT', 'bag', 'Product grade and package weight as specified.', 5),
  ('phase5_agri_06', 'agriculture', 'Crop protection product', 'Crop protection', 'Approved product', 'PRODUCT', 'unit', 'Product name, active ingredient, and package size as specified.', 6),
  ('phase5_agri_07', 'agriculture', 'Knapsack sprayer', 'Farm equipment', 'Application equipment', 'PRODUCT', 'unit', 'Tank capacity and included accessories as specified.', 7),
  ('phase5_agri_08', 'agriculture', 'Drip irrigation kit', 'Irrigation', 'Water delivery', 'PRODUCT', 'kit', 'Area coverage, pipe length, and fittings as specified.', 8),
  ('phase5_agri_09', 'agriculture', 'Animal feed', 'Livestock supplies', 'Feed', 'PRODUCT', 'bag', 'Animal type, feed type, and bag weight as specified.', 9),
  ('phase5_agri_10', 'agriculture', 'Veterinary supply item', 'Livestock supplies', 'Veterinary product', 'PRODUCT', 'unit', 'Product and package size as specified by the buyer.', 10),

  ('phase5_office_01', 'office_supplies', 'A4 copy paper', 'Stationery', 'Paper', 'PRODUCT', 'ream', 'Paper weight and sheets per ream as specified.', 1),
  ('phase5_office_02', 'office_supplies', 'Writing stationery set', 'Stationery', 'Writing supplies', 'PRODUCT', 'set', 'Contents and quantities as specified.', 2),
  ('phase5_office_03', 'office_supplies', 'Desktop computer', 'Information technology', 'Computers', 'PRODUCT', 'unit', 'Processor, memory, storage, and warranty as specified.', 3),
  ('phase5_office_04', 'office_supplies', 'Laptop computer', 'Information technology', 'Computers', 'PRODUCT', 'unit', 'Processor, memory, storage, and warranty as specified.', 4),
  ('phase5_office_05', 'office_supplies', 'Multifunction printer', 'Information technology', 'Printers', 'PRODUCT', 'unit', 'Print technology, network features, and consumables as specified.', 5),
  ('phase5_office_06', 'office_supplies', 'Office desk', 'Furniture', 'Desks', 'PRODUCT', 'unit', 'Dimensions, material, and assembly requirements as specified.', 6),
  ('phase5_office_07', 'office_supplies', 'Office chair', 'Furniture', 'Seating', 'PRODUCT', 'unit', 'Ergonomic features, material, and warranty as specified.', 7),
  ('phase5_office_08', 'office_supplies', 'Filing cabinet', 'Furniture', 'Storage', 'PRODUCT', 'unit', 'Drawer count, dimensions, and locking requirements as specified.', 8),
  ('phase5_office_09', 'office_supplies', 'Network switch', 'Information technology', 'Networking', 'PRODUCT', 'unit', 'Port count, speed, and management features as specified.', 9),
  ('phase5_office_10', 'office_supplies', 'Projector', 'Information technology', 'Presentation equipment', 'PRODUCT', 'unit', 'Brightness, resolution, connectivity, and warranty as specified.', 10),

  ('phase5_med_01', 'medical_lab', 'Laboratory microscope', 'Laboratory equipment', 'Optical equipment', 'PRODUCT', 'unit', 'Magnification, illumination, and included objectives as specified.', 1),
  ('phase5_med_02', 'medical_lab', 'Centrifuge', 'Laboratory equipment', 'Sample processing', 'PRODUCT', 'unit', 'Rotor type, capacity, and speed range as specified.', 2),
  ('phase5_med_03', 'medical_lab', 'Micropipette', 'Laboratory equipment', 'Liquid handling', 'PRODUCT', 'unit', 'Volume range and calibration documentation as specified.', 3),
  ('phase5_med_04', 'medical_lab', 'Pipette tip pack', 'Laboratory consumables', 'Liquid handling', 'PRODUCT', 'pack', 'Volume range, sterility, and pack quantity as specified.', 4),
  ('phase5_med_05', 'medical_lab', 'Laboratory reagent', 'Laboratory consumables', 'Reagents', 'PRODUCT', 'bottle', 'Reagent name, grade, concentration, and pack size as specified.', 5),
  ('phase5_med_06', 'medical_lab', 'Diagnostic test kit', 'Diagnostics', 'Test kits', 'PRODUCT', 'kit', 'Test type, number of tests, and storage requirements as specified.', 6),
  ('phase5_med_07', 'medical_lab', 'Laboratory refrigerator', 'Laboratory equipment', 'Cold storage', 'PRODUCT', 'unit', 'Capacity, temperature range, and monitoring features as specified.', 7),
  ('phase5_med_08', 'medical_lab', 'Autoclave', 'Laboratory equipment', 'Sterilisation equipment', 'PRODUCT', 'unit', 'Chamber capacity, cycle controls, and installation needs as specified.', 8),
  ('phase5_med_09', 'medical_lab', 'Examination gloves', 'Medical consumables', 'Protective supplies', 'PRODUCT', 'box', 'Material, size, and gloves per box as specified.', 9),
  ('phase5_med_10', 'medical_lab', 'Laboratory glassware set', 'Laboratory consumables', 'Glassware', 'PRODUCT', 'set', 'Glassware types, capacities, and quantities as specified.', 10),

  ('phase5_ind_01', 'industrial', 'Structural steel section', 'Raw materials', 'Steel', 'PRODUCT', 'length', 'Profile, grade, dimensions, and length as specified.', 1),
  ('phase5_ind_02', 'industrial', 'Aluminium sheet', 'Raw materials', 'Aluminium', 'PRODUCT', 'sheet', 'Alloy, thickness, dimensions, and finish as specified.', 2),
  ('phase5_ind_03', 'industrial', 'Industrial fastener assortment', 'Maintenance supplies', 'Fasteners', 'PRODUCT', 'box', 'Fastener types, grades, sizes, and quantities as specified.', 3),
  ('phase5_ind_04', 'industrial', 'Bearing', 'Machine components', 'Bearings', 'PRODUCT', 'unit', 'Bearing reference, dimensions, and load rating as specified.', 4),
  ('phase5_ind_05', 'industrial', 'Drive belt', 'Machine components', 'Belts', 'PRODUCT', 'unit', 'Belt profile, length, and compatibility as specified.', 5),
  ('phase5_ind_06', 'industrial', 'Hand tool set', 'Tools', 'Workshop tools', 'PRODUCT', 'set', 'Tool types, sizes, and storage case as specified.', 6),
  ('phase5_ind_07', 'industrial', 'Power tool', 'Tools', 'Powered tools', 'PRODUCT', 'unit', 'Tool type, power rating, accessories, and warranty as specified.', 7),
  ('phase5_ind_08', 'industrial', 'Industrial lubricant', 'Maintenance supplies', 'Lubricants', 'PRODUCT', 'container', 'Lubricant grade, application, and container size as specified.', 8),
  ('phase5_ind_09', 'industrial', 'Personal protective equipment set', 'Workplace safety', 'Protective equipment', 'PRODUCT', 'set', 'Required equipment, sizes, and applicable standards as specified.', 9),
  ('phase5_ind_10', 'industrial', 'Preventive maintenance service', 'Services', 'Maintenance', 'SERVICE', 'visit', 'Equipment scope, inspection tasks, and service interval as specified.', 10),

  ('phase5_edu_01', 'education_tvet', 'Textbook', 'Learning resources', 'Books', 'PRODUCT', 'copy', 'Title, author, edition, and ISBN as specified.', 1),
  ('phase5_edu_02', 'education_tvet', 'Exercise book', 'Learning resources', 'Stationery', 'PRODUCT', 'pack', 'Page count, ruling, cover, and pack quantity as specified.', 2),
  ('phase5_edu_03', 'education_tvet', 'Classroom whiteboard', 'Classroom equipment', 'Teaching aids', 'PRODUCT', 'unit', 'Dimensions, surface, frame, and mounting requirements as specified.', 3),
  ('phase5_edu_04', 'education_tvet', 'Student desk and chair', 'Classroom furniture', 'Furniture', 'PRODUCT', 'set', 'Age group, material, dimensions, and quantity as specified.', 4),
  ('phase5_edu_05', 'education_tvet', 'School uniform set', 'Uniforms', 'Apparel', 'PRODUCT', 'set', 'Garments, sizes, fabric, colours, and branding as specified.', 5),
  ('phase5_edu_06', 'education_tvet', 'Science laboratory glassware', 'Laboratory supplies', 'Glassware', 'PRODUCT', 'set', 'Glassware types, capacities, and quantities as specified.', 6),
  ('phase5_edu_07', 'education_tvet', 'Basic laboratory apparatus', 'Laboratory supplies', 'Teaching equipment', 'PRODUCT', 'set', 'Apparatus list, quantities, and intended course level as specified.', 7),
  ('phase5_edu_08', 'education_tvet', 'Computer workstation', 'Information technology', 'Computers', 'PRODUCT', 'unit', 'Processor, memory, storage, software, and warranty as specified.', 8),
  ('phase5_edu_09', 'education_tvet', 'Workshop hand tool set', 'TVET workshop', 'Tools', 'PRODUCT', 'set', 'Trade area, tool types, sizes, and quantities as specified.', 9),
  ('phase5_edu_10', 'education_tvet', 'Training material printing', 'Learning resources', 'Printing', 'SERVICE', 'copy', 'Content, page count, format, binding, and quantity as specified.', 10),

  ('phase5_pro_01', 'professional_services', 'Discovery and consultation', 'Advisory', 'Discovery', 'SERVICE', 'session', 'Meeting scope, attendees, and expected outcome as specified.', 1),
  ('phase5_pro_02', 'professional_services', 'Legal document review', 'Legal services', 'Review', 'SERVICE', 'document', 'Document type, page count, and review depth as specified.', 2),
  ('phase5_pro_03', 'professional_services', 'Contract drafting', 'Legal services', 'Drafting', 'SERVICE', 'document', 'Contract type, parties, and included revisions as specified.', 3),
  ('phase5_pro_04', 'professional_services', 'Bookkeeping services', 'Accounting', 'Bookkeeping', 'SERVICE', 'month', 'Transaction volume, accounts, and reporting period as specified.', 4),
  ('phase5_pro_05', 'professional_services', 'Financial statement preparation', 'Accounting', 'Reporting', 'SERVICE', 'report', 'Reporting period, accounting basis, and deliverables as specified.', 5),
  ('phase5_pro_06', 'professional_services', 'Tax preparation support', 'Accounting', 'Tax services', 'SERVICE', 'return', 'Entity type, reporting period, and scope of support as specified.', 6),
  ('phase5_pro_07', 'professional_services', 'Business process assessment', 'Consulting', 'Assessment', 'SERVICE', 'project', 'Departments, review period, and assessment outputs as specified.', 7),
  ('phase5_pro_08', 'professional_services', 'Management consulting', 'Consulting', 'Advisory', 'SERVICE', 'day', 'Objectives, seniority, work days, and deliverables as specified.', 8),
  ('phase5_pro_09', 'professional_services', 'Project implementation support', 'Consulting', 'Implementation', 'SERVICE', 'day', 'Project scope, work days, dependencies, and outputs as specified.', 9),
  ('phase5_pro_10', 'professional_services', 'Training workshop', 'Professional training', 'Training', 'SERVICE', 'session', 'Topic, participant count, duration, and materials as specified.', 10)
) AS v("id", "slug", "name", "category", "subcategory", "kind", "unit", "description", "sortOrder")
JOIN "IndustryPack" p ON p."slug" = v."slug"
WHERE NOT EXISTS (
  SELECT 1 FROM "IndustryPackItem" existing
  WHERE existing."packId" = p."id" AND existing."name" = v."name"
)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "IndustryPackTemplate" ("id", "packId", "name", "description", "workflow", "lineItems", "defaultNotes", "defaultTerms")
SELECT v."id", p."id", v."name", v."description", v."workflow", v."lineItems"::jsonb, v."defaultNotes", v."defaultTerms"
FROM (VALUES
  ('phase5_agri_template_01', 'agriculture', 'Farm input supply', 'Quote a scheduled supply of farm inputs.', 'PRODUCT_SUPPLY', '[{"description":"Seeds","unit":"kg"},{"description":"Fertiliser","unit":"bag"},{"description":"Delivery","unit":"trip"}]', 'Confirm varieties, grades, quantities, and delivery location before ordering.', 'Prices and product suitability must be confirmed with the buyer before supply.'),
  ('phase5_agri_template_02', 'agriculture', 'Irrigation setup', 'Quote an irrigation equipment supply and setup.', 'EQUIPMENT_AND_INSTALLATION', '[{"description":"Drip irrigation kit","unit":"kit"},{"description":"Installation labour","unit":"hour"},{"description":"Commissioning","unit":"visit"}]', 'Confirm the site area, water source, and system requirements before installation.', 'Additional site work or materials require buyer approval before proceeding.'),
  ('phase5_office_template_01', 'office_supplies', 'Office equipment supply', 'Quote office technology and equipment supply.', 'PRODUCT_SUPPLY', '[{"description":"Computer equipment","unit":"unit"},{"description":"Printer","unit":"unit"},{"description":"Delivery","unit":"trip"}]', 'Confirm technical specifications, warranty, and delivery location.', 'Substitutions require buyer approval before supply.'),
  ('phase5_office_template_02', 'office_supplies', 'Workspace furnishing', 'Quote desks, seating, and storage for a workspace.', 'FURNITURE_SUPPLY', '[{"description":"Office desk","unit":"unit"},{"description":"Office chair","unit":"unit"},{"description":"Assembly","unit":"unit"}]', 'Confirm measurements, finishes, and access for delivery.', 'Assembly and delivery scope is limited to the items listed.'),
  ('phase5_med_template_01', 'medical_lab', 'Laboratory equipment supply', 'Quote laboratory equipment and setup requirements.', 'EQUIPMENT_SUPPLY', '[{"description":"Laboratory equipment","unit":"unit"},{"description":"Accessories","unit":"set"},{"description":"Installation","unit":"visit"}]', 'Confirm specifications, power requirements, and installation needs with the buyer.', 'Product documentation and warranty details should be confirmed before supply.'),
  ('phase5_med_template_02', 'medical_lab', 'Laboratory consumables', 'Quote laboratory consumables by product and package size.', 'CONSUMABLES_SUPPLY', '[{"description":"Reagents","unit":"bottle"},{"description":"Pipette tips","unit":"pack"},{"description":"Protective supplies","unit":"box"}]', 'Confirm grade, packaging, storage, and requested quantities.', 'Availability and storage requirements must be confirmed before fulfilment.'),
  ('phase5_ind_template_01', 'industrial', 'Maintenance materials supply', 'Quote specified maintenance and replacement materials.', 'MRO_SUPPLY', '[{"description":"Machine components","unit":"unit"},{"description":"Fasteners","unit":"box"},{"description":"Delivery","unit":"trip"}]', 'Confirm part references, dimensions, and compatibility before ordering.', 'Compatibility must be verified against the buyer-provided equipment details.'),
  ('phase5_ind_template_02', 'industrial', 'Preventive maintenance visit', 'Quote a scheduled equipment inspection and service visit.', 'MAINTENANCE_SERVICE', '[{"description":"Inspection","unit":"hour"},{"description":"Preventive maintenance","unit":"hour"},{"description":"Service report","unit":"report"}]', 'Confirm equipment list, access conditions, and maintenance window.', 'Repairs beyond the agreed scope require separate approval.'),
  ('phase5_edu_template_01', 'education_tvet', 'Learning materials supply', 'Quote educational books and classroom resources.', 'EDUCATION_SUPPLY', '[{"description":"Textbooks","unit":"copy"},{"description":"Exercise books","unit":"pack"},{"description":"Delivery","unit":"trip"}]', 'Confirm titles, editions, class levels, and delivery schedule.', 'Book editions and substitutions require buyer confirmation.'),
  ('phase5_edu_template_02', 'education_tvet', 'TVET workshop setup', 'Quote tools and equipment for a training workshop.', 'WORKSHOP_EQUIPMENT', '[{"description":"Workshop tools","unit":"set"},{"description":"Safety equipment","unit":"set"},{"description":"Setup","unit":"visit"}]', 'Confirm trade area, learner capacity, and required specifications.', 'Training equipment scope is limited to the listed items.'),
  ('phase5_pro_template_01', 'professional_services', 'Advisory engagement', 'Quote professional advice with defined deliverables.', 'SERVICE_ENGAGEMENT', '[{"description":"Discovery and consultation","unit":"session"},{"description":"Professional services","unit":"hour"},{"description":"Written deliverable","unit":"report"}]', 'Confirm scope, milestones, review cycles, and named deliverables before work begins.', 'Work outside the agreed scope requires written approval and a separate quotation.'),
  ('phase5_pro_template_02', 'professional_services', 'Fixed-scope project', 'Quote a professional project with staged outputs.', 'PROJECT_SCOPE', '[{"description":"Assessment","unit":"project"},{"description":"Implementation support","unit":"day"},{"description":"Final handover","unit":"report"}]', 'List assumptions, exclusions, dependencies, and acceptance criteria in the quote.', 'The quote covers only the listed deliverables and agreed revision rounds.')
) AS v("id", "slug", "name", "description", "workflow", "lineItems", "defaultNotes", "defaultTerms")
JOIN "IndustryPack" p ON p."slug" = v."slug"
WHERE NOT EXISTS (
  SELECT 1 FROM "IndustryPackTemplate" existing
  WHERE existing."packId" = p."id" AND existing."name" = v."name"
)
ON CONFLICT ("id") DO NOTHING;
