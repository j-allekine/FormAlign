# Fetal Death Certificate Field Map

Source: `fetal death scanned.pdf` (Municipal Form No. 103A, Revised January 2007), one scanned page.

This is the semantic field map for planning the fetal-death workflow. Field coordinates, baselines, widths, font sizes, and alignment are stored in `src/assets/fetal-death.v1.json` and use the same PDF-point layout model as the death certificate. The scan is a flat image, not a fillable PDF. The mapped output has been visually checked against the scan; final printer calibration still needs a plain-paper check.

## Header and fetus

| Form item | Proposed key | Input | Printed field / options |
| --- | --- | --- | --- |
| Header | `province` | Text | Province |
| Header | `city_municipality` | Text | City/Municipality |
| Header | `registry_number` | Text | Registry No. |
| 1 | `fetus_first_name` | Text | Name — First |
| 1 | `fetus_middle_name` | Text | Name — Middle |
| 1 | `fetus_last_name` | Text | Name — Last |
| 2 | `fetus_sex` | Single choice | Male / Female / Undetermined |
| 3 | `date_of_delivery` | Date | Day / Month / Year |
| 4 | `delivery_place_address` | Text | Hospital/Clinic/Institution or House No., Street, Barangay |
| 4 | `delivery_place_city_municipality` | Text | City/Municipality |
| 4 | `delivery_place_province` | Text | Province |
| 5a | `delivery_type` | Choice + conditional text | Single / Twin / Triplet / Other; show `delivery_type_other` only for Other |
| 5b | `fetus_multiple_delivery_order` | Choice or short text | First / Second / Third / etc.; applicable for multiple delivery |
| 5c | `delivery_method` | Choice + conditional text | Normal spontaneous vertex / Other; show `delivery_method_other` for Other |
| 5d | `birth_order` | Choice or short text | First / Second / Third / etc.; live births and fetal deaths including this delivery |
| 5e | `fetus_weight_grams` | Number | Weight of fetus, grams |

## Mother

| Form item | Proposed key | Input | Printed field / options |
| --- | --- | --- | --- |
| 6 | `mother_maiden_first_name` | Text | Maiden name — First |
| 6 | `mother_maiden_middle_name` | Text | Maiden name — Middle |
| 6 | `mother_maiden_last_name` | Text | Maiden name — Last |
| 7 | `mother_citizenship` | Searchable choice | Citizenship |
| 8 | `mother_religion` | Searchable choice | Religion/Religious sect |
| 9 | `mother_occupation` | Text | Occupation |
| 10 | `mother_age_at_delivery_years` | Whole number | Age at time of delivery, completed years |
| 11a | `mother_children_born_alive_total` | Whole number | Total number of children born alive |
| 11b | `mother_children_still_living` | Whole number | Number of children still living |
| 11c | `mother_children_born_alive_now_dead` | Whole number | Children born alive but now dead |
| 12 | `mother_residence_address` | Text | House No., Street, Barangay |
| 12 | `mother_residence_city_municipality` | Text | City/Municipality |
| 12 | `mother_residence_province` | Text | Province |
| 12 | `mother_residence_country` | Text | Country |

## Father and parents’ marriage

| Form item | Proposed key | Input | Printed field / options |
| --- | --- | --- | --- |
| 13 | `father_first_name` | Text | Name — First |
| 13 | `father_middle_name` | Text | Name — Middle |
| 13 | `father_last_name` | Text | Name — Last |
| 14 | `father_citizenship` | Searchable choice | Citizenship |
| 15 | `father_religion` | Searchable choice | Religion/Religious sect |
| 16 | `father_occupation` | Text | Occupation |
| 17 | `father_age_at_delivery_years` | Whole number | Age at time of delivery, completed years |
| 18a | `parents_marriage_month` | Date part | Month |
| 18a | `parents_marriage_day` | Date part | Day |
| 18a | `parents_marriage_year` | Date part | Year |
| 18b | `parents_marriage_city_municipality` | Text | Place — City/Municipality |
| 18b | `parents_marriage_province` | Text | Province |
| 18b | `parents_marriage_country` | Text | Country |

## Medical certificate

| Form item | Proposed key | Input | Printed field / options |
| --- | --- | --- | --- |
| 19a | `cause_fetus_main` | Long text | Main disease/condition of fetus |
| 19b | `cause_fetus_other` | Long text | Other diseases/conditions of the fetus |
| 19c | `cause_maternal_main_affecting_fetus` | Long text | Main maternal disease/condition affecting fetus |
| 19d | `cause_maternal_other_affecting_fetus` | Long text | Other maternal disease/condition affecting fetus |
| 19e | `cause_other_relevant_circumstances` | Long text | Other relevant circumstances |
| 20 | `fetus_died_timing` | Single choice | Before Labor / During labor-delivery / Unknown |
| 21 | `pregnancy_length_weeks` | Whole number | Length of pregnancy, completed weeks |
| 22a | `attendant_type` | Single choice | Physician / Nurse / Midwife / Hilot or Traditional Birth Attendant / None / Others |
| 22a | `attendant_other` | Conditional text | Specify only when Others is selected |
| 22b | `attendant_attended_death` | Single choice | Attended / Did not attend |
| 22b | `fetal_death_time` | Time | Time of fetal death, AM/PM |
| 22b | `attendant_signature` | Signature/reference | Signature line; typically not generated by the app |
| 22b | `attendant_name` | Text | Name in print |
| 22b | `attendant_title` | Text | Title or Position |
| 22b | `attendant_address` | Long text | Address |
| 22b | `attendant_certification_date` | Date | Date |
| Reviewed by | `reviewer_name` | Text | Health officer printed name |
| Reviewed by | `reviewer_signature` | Signature/reference | Signature over printed name; typically handwritten |
| Reviewed by | `reviewer_date` | Date | Date |

## Disposition, informant, and registrar

| Form item | Proposed key | Input | Printed field / options |
| --- | --- | --- | --- |
| 23 | `corpse_disposal` | Choice + conditional text | Burial / Cremation / Other; show `corpse_disposal_other` for Other |
| 24 | `burial_cremation_permit_number` | Text | Permit number |
| 24 | `burial_cremation_permit_date_issued` | Date | Date issued |
| 25 | `autopsy` | Single choice | Yes / No |
| 26 | `cemetery_crematory_name_address` | Long text | Name and address of cemetery or crematory |
| 27 | `informant_signature` | Signature/reference | Signature line; typically handwritten |
| 27 | `informant_name` | Text | Name in print |
| 27 | `informant_relationship` | Text or searchable choice | Relationship to the deceased |
| 27 | `informant_address` | Long text | Address |
| 27 | `informant_date` | Date | Date |
| 28 | `preparer_signature` | Signature/reference | Signature line; typically handwritten |
| 28 | `preparer_name` | Text | Name in print |
| 28 | `preparer_title` | Text | Title or Position |
| 28 | `preparer_date` | Date | Date |
| 29 | `received_by_signature` | Signature/reference | Signature line; typically handwritten |
| 29 | `received_by_name` | Text | Name in print |
| 29 | `received_by_title` | Text | Title or Position |
| 29 | `received_by_date` | Date | Date |
| 30 | `registrar_signature` | Signature/reference | Signature line; typically handwritten |
| 30 | `registrar_name` | Text | Name in print |
| 30 | `registrar_title` | Text | Title or Position |
| 30 | `registrar_date` | Date | Date |
| Remarks | `remarks_annotations` | Long text | Remarks/Annotations (LCR/OCRG use only) |

## Implementation notes

- Keep mother, father, and fetus names in separate first/middle/last fields.
- Use date-only inputs for delivery, parents’ marriage, permit issue, and certification dates. Use a time-only input for the fetal death time.
- Make conditional “Other” text appear only after its related option is selected (items 5a, 5c, 22a, and 23).
- Item 20 and item 22b are separate facts: item 20 records whether the fetus died before labor, during labor/delivery, or is unknown; item 22b records whether the attendant attended the death.
- Do not treat the civil registrar office coding boxes at the bottom as ordinary user fields. They are office-use codes for items 7, 8, 9, 12, 14, and 15.
- Signature lines are shown in the map for completeness; keep handwritten signature areas out of generated text by default.
- Many data concepts can reuse the current certificate workflow (province, city/municipality, registry number, citizenship, religion, occupation, residence, attendant, informant, preparer, registrar). Fetal certificate values should still use distinct keys to prevent accidental mixing between certificate types.
