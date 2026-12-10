-- Point the creatures created before thumbnails existed to the 224px WebP
-- thumbnails uploaded to creatures/thumbs/<id>.webp (only ids that were uploaded).
update public.creatures
set thumb_path = 'thumbs/' || id || '.webp'
where thumb_path is null
  and id in (
  '3b18ebcf-8577-40bc-a869-821917347eb5',
  '40a4e05d-702f-441b-b5af-e8a4980b1b50',
  '4b0482b8-c368-4b0e-aeb8-96f5f357b42a',
  'ba0a1dbe-45ba-49f9-aa51-8e06b5f44863',
  '32cc28c4-7189-4bbc-8ce9-6338e3593419',
  '643bd57f-4ce1-4e2c-82d9-3d92cc01b0f4',
  '4b36a182-2dd7-4094-ad4d-8daa86bdb6a4',
  '75b5e17e-0859-4353-906b-b5a4a348c7d4',
  '7d1eff92-698f-49c2-bffb-e60dbec76247',
  'fea3ce8c-961a-41fd-8d6f-49d8ba9e25d6',
  '9966662a-0c5d-4d06-a7cb-263937c0fc29',
  '8c9ee61e-99fb-49b8-9fcb-60c05aed0dd5',
  'd6e2888c-a92d-48cb-ae85-d2f09335445f',
  'd9206df5-f56b-4a0b-bc55-951c7863ba3d',
  '2a530153-3a13-4edd-aa72-b5f6843408a7',
  '2464494d-d51f-4e06-bf7c-d692ee79a3cc',
  '2ab327d8-9fe1-4c92-b85b-3c0324c25538',
  'b7fae5ff-661d-446c-8a13-9ee8cf5ae634',
  'eb23309e-f0f8-44dd-be70-ae3283e5fb8b',
  '5ae541fa-f1d9-4db3-b743-ac49399a539f',
  'fe6bd212-547d-48c2-9a5a-0312f172a581',
  '45a214db-b902-4bb1-bf25-d980c1483c5e',
  '629e363c-5961-4085-a6e1-37c1a14f727b',
  'c6904771-71c4-4eaa-9a75-961059b06508',
  'd3b842be-23ca-46a2-bd91-62bb4fabd545',
  '03b9be34-d748-4e36-aff6-7ce92b73075f',
  '3814f6c8-78e4-4cc2-b39b-a9aa5f1a794d',
  '7557a821-3ee7-42dd-8dbb-2ffb450824e0',
  '27fa704c-82ae-4814-870d-be28b6d71246',
  '97ae58d0-ab33-4c47-8ad7-db23a9327ac3',
  'f9c0c12f-87c2-4afc-9e89-22c5d2f90b2d',
  '317c30f5-9b73-4be8-9e5e-e638b9da3f58'
  );
