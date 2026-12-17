
function tokenToState(
  tokenId,
  token,
  pcData = null
) {
  const hpInfo =
    token.options?.hitPointInfo || {};

  const walkingSpeed =
    pcData?.speeds?.find(
      speed =>
        speed.name === "Walking"
    )?.distance;

  const abilities =
    Array.isArray(pcData?.abilities)
      ? pcData.abilities
      : [];

  const pcEffects =
    token.options?.avttPcEffects &&
    typeof token.options.avttPcEffects ===
      "object"
      ? token.options.avttPcEffects
      : {};

  function applyEffects(
    baseValue,
    effects
  ) {
    let value =
      Number(baseValue);

    if (!Number.isFinite(value)) {
      value = 0;
    }

    const entries =
      Array.isArray(effects)
        ? effects
        : [];

    // Apply the newest SET effect first.
    const setEffects =
      entries.filter(effect =>
        effect?.operation === "set"
      );

    if (setEffects.length) {
      const newestSet =
        [...setEffects].sort(
          (a, b) =>
            Number(a?.updatedAt || 0) -
            Number(b?.updatedAt || 0)
        ).at(-1);

      const setValue =
        Number(newestSet?.value);

      if (Number.isFinite(setValue)) {
        value = setValue;
      }
    }

    // Apply all remaining effects in stored order.
    entries
      .filter(effect =>
        effect?.operation !== "set"
      )
      .forEach(effect => {
        const amount =
          Number(effect?.value);

        if (!Number.isFinite(amount)) {
          return;
        }

        switch (effect?.operation) {
          case "add":
            value += amount;
            break;

          case "subtract":
            value -= amount;
            break;

          case "multiply":
            value *= amount;
            break;

          case "divide":
            if (amount !== 0) {
              value /= amount;
            }
            break;
        }
      });

    return value;
  }

  function findAbility(
    name,
    abbreviation
  ) {
    const ability =
      abilities.find(entry => {
        const entryName =
          String(entry?.name || "")
            .toLowerCase();

        const entryAbbreviation =
          String(
            entry?.abbreviation ||
            entry?.shortName ||
            ""
          ).toLowerCase();

        return (
          entryName ===
            name.toLowerCase() ||
          entryName ===
            abbreviation.toLowerCase() ||
          entryAbbreviation ===
            abbreviation.toLowerCase()
        );
      });

    const score =
      Number(
        ability?.score ??
        ability?.value ??
        ability?.totalScore ??
        10
      );

    const calculatedModifier =
      Math.floor(
        (score - 10) / 2
      );

    const modifier =
      Number(
        ability?.modifier ??
        ability?.mod ??
        calculatedModifier
      );

    return {
      score:
        Number.isFinite(score)
          ? score
          : 10,

      modifier:
        Number.isFinite(modifier)
          ? modifier
          : calculatedModifier,

      raw:
        ability || null
    };
  }

  function highestNumericValue(entries) {
    const values =
      (
        Array.isArray(entries)
          ? entries
          : []
      )
        .map(entry =>
          Number(
            entry?.value ??
            entry?.total ??
            entry?.modifier ??
            entry?.dc
          )
        )
        .filter(Number.isFinite);

    return values.length
      ? Math.max(...values)
      : 0;
  }

  function getSheetExhaustionLevel(
    pcData
  ) {
    const conditions =
      Array.isArray(
        pcData?.conditions
      )
        ? pcData.conditions
        : [];

    const exhaustionEntry =
      conditions.find(entry => {
        const name =
          typeof entry === "string"
            ? entry
            : entry?.name;

        return (
          String(name || "")
            .trim()
            .toLowerCase() ===
          "exhaustion"
        );
      });

    const level =
      Number(
        exhaustionEntry?.level
      );

    return Number.isFinite(level)
      ? level
      : 0;
  }

  const baseAbilities = {
    STR:
      findAbility(
        "Strength",
        "STR"
      ),

    DEX:
      findAbility(
        "Dexterity",
        "DEX"
      ),

    CON:
      findAbility(
        "Constitution",
        "CON"
      ),

    INT:
      findAbility(
        "Intelligence",
        "INT"
      ),

    WIS:
      findAbility(
        "Wisdom",
        "WIS"
      ),

    CHA:
      findAbility(
        "Charisma",
        "CHA"
      )
  };

  const baseAbilitySaves = {};

  const abilityDefinitions = {
    STR: ["str", "strength"],
    DEX: ["dex", "dexterity"],
    CON: ["con", "constitution"],
    INT: ["int", "intelligence"],
    WIS: ["wis", "wisdom"],
    CHA: ["cha", "charisma"]
  };

  Object.entries(
    abilityDefinitions
  ).forEach(
    ([shortName, names]) => {
      const [code, fullName] =
        names;

      const ability =
        baseAbilities[shortName];

      const savingThrow =
        Array.isArray(
          pcData?.savingThrows
        )
          ? pcData.savingThrows.find(
              entry => {
                const entryName =
                  String(
                    entry?.name ||
                    entry?.ability ||
                    entry?.stat ||
                    ""
                  ).toLowerCase();

                return (
                  entryName === code ||
                  entryName === fullName
                );
              }
            )
          : null;

      const directValue =
        pcData?.[`${code}Save`] ??
        pcData?.[`${fullName}Save`] ??
        ability.raw?.save ??
        ability.raw?.saveModifier ??
        ability.raw?.savingThrow ??
        savingThrow?.modifier ??
        savingThrow?.value ??
        savingThrow?.bonus;

      const numeric =
        Number(
          directValue ??
          ability.modifier
        );

      baseAbilitySaves[shortName] =
        Number.isFinite(numeric)
          ? numeric
          : ability.modifier;
    }
  );

  const overriddenAbilities = {};

  Object.entries(
    baseAbilities
  ).forEach(
    ([abilityName, ability]) => {
      const score =
        Math.max(
          1,
          Math.round(
            applyEffects(
              ability.score,
              pcEffects[abilityName]
            )
          )
        );

      overriddenAbilities[
        abilityName
      ] = {
        score,

        modifier:
          Math.floor(
            (score - 10) / 2
          )
      };
    }
  );

  const overriddenAbilitySaves = {};

  Object.entries(
    baseAbilitySaves
  ).forEach(
    ([abilityName, baseSave]) => {
      const oldModifier =
        baseAbilities[abilityName]
          ?.modifier ?? 0;

      const newModifier =
        overriddenAbilities[abilityName]
          ?.modifier ?? oldModifier;

      overriddenAbilitySaves[
        abilityName
      ] =
        Number(baseSave || 0) +
        (
          newModifier -
          oldModifier
        );
    }
  );

  const baseArmorClass =
    Number(
      token.options?.armorClass ??
      pcData?.armorClass ??
      0
    );

  const baseSpeed =
    Number(
      walkingSpeed ??
      token.options?.speed ??
      token.options?.speeds?.walk ??
      token.options?.speeds?.walking ??
      0
    );

  const baseMaxHp =
    Number(
      hpInfo.maximum ??
      token.options?.max_hp ??
      0
    );

  const armorClass =
    Math.round(
      applyEffects(
        baseArmorClass,
        pcEffects.armorClass
      )
    );

  const speed =
    Math.max(
      0,
      Math.round(
        applyEffects(
          baseSpeed,
          pcEffects.speed
        )
      )
    );

  const maxHp =
    Math.max(
      1,
      Math.round(
        applyEffects(
          baseMaxHp,
          pcEffects.maxHp
        )
      )
    );

  const spellSaveDc =
    highestNumericValue(
      pcData?.castingInfo?.saveDcs
    );

  const spellAttackBonus =
    highestNumericValue(
      pcData?.castingInfo
        ?.spellAttacks
    );

  const proficiency =
    Number(
      pcData?.proficiencyBonus ?? 0
    );

  // Resistances/immunities/vulnerabilities all come from the sheet as
  // arrays of {name, type} (type distinguishes damage vs. condition
  // entries, e.g. condition immunities like Paralyzed) — only the name
  // is needed for display.
  function normalizeNamedTraitList(entries) {
    return (
      Array.isArray(entries)
        ? entries
        : []
    )
      .map(entry =>
        typeof entry === "string"
          ? entry.trim()
          : String(
              entry?.name || ""
            ).trim()
      )
      .filter(Boolean);
  }

  // Armor/Weapon/Tool proficiencies and Known Languages are all stored
  // as the same shape: {group: "Armor"|"Weapons"|"Tools"|"Languages",
  // values: "comma, separated, string"}.
  function normalizeProficiencyGroups(
    entries
  ) {
    return (
      Array.isArray(entries)
        ? entries
        : []
    )
      .map(entry => ({
        group:
          String(
            entry?.group || ""
          ).trim(),

        values:
          String(
            entry?.values || ""
          ).trim()
      }))
      .filter(entry =>
        entry.group &&
        entry.values
      );
  }

  // Senses (Darkvision, Blindsight, Truesight, ...) report their
  // distance pre-formatted as text (e.g. "120 ft."), unlike speeds
  // below which report a bare number.
  function normalizeSenseList(
    entries
  ) {
    return (
      Array.isArray(entries)
        ? entries
        : []
    )
      .map(entry => ({
        name:
          String(
            entry?.name || ""
          ).trim(),

        distance:
          String(
            entry?.distance ?? ""
          ).trim()
      }))
      // AboveVTT sometimes reports a sense it couldn't name as
      // "Unknown" (seen as an unexplained "Unknown, 5 ft." entry
      // with nothing matching it on the character sheet) — drop
      // those along with entries that have no name at all.
      .filter(
        entry =>
          entry.name &&
          entry.name.toLowerCase() !==
            "unknown"
      );
  }

  function normalizeSpeedList(
    entries
  ) {
    return (
      Array.isArray(entries)
        ? entries
        : []
    )
      .map(entry => ({
        name:
          String(
            entry?.name || ""
          ).trim(),

        distance:
          Number(entry?.distance)
      }))
      .filter(entry =>
        entry.name &&
        Number.isFinite(
          entry.distance
        )
      );
  }

  return {
    id:
      tokenId,

    name:
      token.options?.name ||
      "Token",

    itemType:
      token.options?.itemType ||
      "",

    hp:
      hpInfo.current ??
      token.options?.hp ??
      null,

    maxHp,

    tempHp:
      hpInfo.temp ??
      token.options?.temp_hp ??
      0,

    armorClass,

    speed,

    conditions:
      token.options?.conditions ||
      [],

    customConditions:
      token.options
        ?.custom_conditions ||
      [],

    exhaustionLevel:
      getSheetExhaustionLevel(
        pcData
      ),

    deathSaveInfo: {
      successCount:
        Number(
          pcData?.deathSaveInfo
            ?.successCount ?? 0
        ),

      failCount:
        Number(
          pcData?.deathSaveInfo
            ?.failCount ?? 0
        )
    },

    spellSaveDc,
    spellAttackBonus,
    proficiencyBonus:
      proficiency,

    grappleDc:
      8 +
      overriddenAbilities.STR
        .modifier +
      proficiency,

    passivePerception:
      pcData?.passivePerception ??
      null,

    passiveInsight:
      pcData?.passiveInsight ??
      null,

    passiveInvestigation:
      pcData?.passiveInvestigation ??
      null,

    darkvision:
      Number(
        token.options?.vision
          ?.feet || 0
      ),

    resistances:
      normalizeNamedTraitList(
        pcData?.resistances
      ),

    immunities:
      normalizeNamedTraitList(
        pcData?.immunities
      ),

    vulnerabilities:
      normalizeNamedTraitList(
        pcData?.vulnerabilities
      ),

    proficiencyGroups:
      normalizeProficiencyGroups(
        pcData?.proficiencyGroups
      ),

    senses:
      normalizeSenseList(
        pcData?.senses
      ),

    speeds:
      normalizeSpeedList(
        pcData?.speeds
      ),

    // Sourced from the slow background refresh above, not this
    // function's own per-second pass — will read as empty arrays
    // until the first refresh completes after a page load.
    feats:
      window
        .__avttCharacterDetailsCache?.[
          pcData?.characterId
        ]?.feats || [],

    featDetails:
      window
        .__avttCharacterDetailsCache?.[
          pcData?.characterId
        ]?.featDetails || [],

    attunedItems:
      window
        .__avttCharacterDetailsCache?.[
          pcData?.characterId
        ]?.attunedItems || [],

    knownSpells:
      window
        .__avttCharacterDetailsCache?.[
          pcData?.characterId
        ]?.knownSpells || [],

    spellSlots:
      window
        .__avttCharacterDetailsCache?.[
          pcData?.characterId
        ]?.spellSlots || [],

    pactMagic:
      window
        .__avttCharacterDetailsCache?.[
          pcData?.characterId
        ]?.pactMagic || [],

    saveModifiers:
      window
        .__avttCharacterDetailsCache?.[
          pcData?.characterId
        ]?.saveModifiers || [],

    classAndLevel:
      window
        .__avttCharacterDetailsCache?.[
          pcData?.characterId
        ]?.classAndLevel || "",

    species:
      window
        .__avttCharacterDetailsCache?.[
          pcData?.characterId
        ]?.species || "",

    classFeatureDetails:
      window
        .__avttCharacterDetailsCache?.[
          pcData?.characterId
        ]?.classFeatureDetails || [],

    classFeatureSubtitle:
      window
        .__avttCharacterDetailsCache?.[
          pcData?.characterId
        ]?.classFeatureSubtitle || "",

    speciesTraitDetails:
      window
        .__avttCharacterDetailsCache?.[
          pcData?.characterId
        ]?.speciesTraitDetails || [],

    backgroundDetails:
      window
        .__avttCharacterDetailsCache?.[
          pcData?.characterId
        ]?.backgroundDetails || null,

    // Already fully computed by AboveVTT itself on the fast
    // per-second path — no extraction needed, unlike everything
    // above this that comes from the slow ~45s character fetch.
    skills:
      Array.isArray(pcData?.skills)
        ? pcData.skills
        : [],

    abilities:
      overriddenAbilities,

    abilitySaves:
      overriddenAbilitySaves,

    pcEffects:
      structuredClone(
        pcEffects
      ),

    portraitUrl:
      pcData?.decorations
        ?.avatar?.avatarUrl ||
      pcData?.image ||
      null,

    cardImage:
      null,

    cardImages:
      null
  };
}

function loadImageForCanvas(src) {
  return new Promise(resolve => {
    if (!src) return resolve(null);

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function renderPlayerCard(
  pc,
  page = "combat"
) {
  const canvas =
    document.createElement("canvas");

  canvas.width = 144;
  canvas.height = 144;

  const ctx =
    canvas.getContext("2d");

  const hp =
    Number(pc.hp || 0);

  const maxHp =
    Number(pc.maxHp || 0);

  const tempHp =
    Number(pc.tempHp || 0);

  const ac =
    pc.armorClass ?? "?";

  const speed =
    pc.speed ?? "?";

  const background =
    "#EEE6D9";

  const darkText =
    "#2C2926";

  const mutedText =
    "#625C56";

  ctx.fillStyle =
    background;

  ctx.fillRect(
    0,
    0,
    144,
    144
  );

  function signedModifier(value) {
    const number =
      Number(value || 0);

    return number >= 0
      ? `+${number}`
      : String(number);
  }

  function drawPcName() {
    ctx.fillStyle =
      darkText;

    ctx.textAlign =
      "center";

    ctx.font =
      "bold 16px Arial";

    const name =
      String(
        pc.name || "PC"
      );

    const shortName =
      name.length > 18
        ? `${name.slice(0, 17)}…`
        : name;

    ctx.fillText(
      shortName,
      72,
      16
    );
  }

  function drawFooter() {
    ctx.fillStyle =
      "#292624";

    ctx.beginPath();

    ctx.roundRect(
      6,
      101,
      63,
      31,
      8
    );

    ctx.fill();

    ctx.beginPath();

    ctx.roundRect(
      75,
      101,
      63,
      31,
      8
    );

    ctx.fill();

    ctx.fillStyle =
      "#EEE6D9";

    ctx.font =
      "bold 15px Arial";

    ctx.textAlign =
      "center";

    ctx.fillText(
      `🛡️ ${ac}`,
      38,
      122
    );

    ctx.fillText(
      `🏃 ${speed}`,
      106,
      122
    );
  }

  function drawDeathCircle(
    x,
    y,
    filled,
    color
  ) {
    ctx.beginPath();

    ctx.arc(
      x,
      y,
      8,
      0,
      Math.PI * 2
    );

    if (filled) {
      ctx.fillStyle =
        color;

      ctx.fill();
    } else {
      ctx.strokeStyle =
        "#77716B";

      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function drawReferencePage(rows) {
    const rowY = [
      31,
      72,
      113
    ];

    rows.forEach(
      ([label, value], index) => {
        const y =
          rowY[index];

        ctx.textAlign =
          "left";

        ctx.fillStyle =
          mutedText;

        ctx.font =
          "bold 15px Arial";

        ctx.fillText(
          String(label),
          11,
          y
        );

        ctx.textAlign =
          "right";

        ctx.fillStyle =
          darkText;

        ctx.font =
          "bold 27px Arial";

        ctx.fillText(
          String(value),
          133,
          y + 5
        );

        if (index < 2) {
          ctx.strokeStyle =
            "rgba(44, 41, 38, 0.18)";

          ctx.lineWidth = 1;

          ctx.beginPath();

          ctx.moveTo(
            11,
            y + 13
          );

          ctx.lineTo(
            133,
            y + 13
          );

          ctx.stroke();
        }
      }
    );

    ctx.textAlign =
      "center";
  }

  function drawAbilityTable(
    abilityNames,
    showSaves
  ) {
    const physicalPage =
      abilityNames[0] === "STR";

    const abilityBackground =
      physicalPage
        ? "#EEE6D9"
        : "#D8D9D1";

    const resultBackground =
      physicalPage
        ? "#DED3CD"
        : "#D8D9D1";

    const abilityText =
      "#292624";

    const resultText =
      "#292624";

    // Main rounded table background.
    ctx.fillStyle =
      abilityBackground;

    ctx.beginPath();

    ctx.roundRect(
      5,
      5,
      134,
      134,
      10
    );

    ctx.fill();

    // MOD/SAVE column background.
    ctx.save();

    ctx.beginPath();

    ctx.roundRect(
      5,
      5,
      134,
      134,
      10
    );

    ctx.clip();

    ctx.fillStyle =
      resultBackground;

    ctx.fillRect(
      94,
      5,
      45,
      134
    );

    ctx.restore();

    // Table dividers.
    ctx.strokeStyle =
      "rgba(41, 38, 36, 0.22)";

    ctx.lineWidth = 1;

    ctx.beginPath();
    ctx.moveTo(10, 35);
    ctx.lineTo(134, 35);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(53, 35);
    ctx.lineTo(53, 134);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(94, 5);
    ctx.lineTo(94, 134);
    ctx.stroke();

    // MOD/SAVE centered across the entire table.
    ctx.fillStyle =
      resultText;

    ctx.textAlign =
      "center";

    ctx.font =
      "bold 14px Arial";

    ctx.fillText(
      showSaves
        ? "SAVE"
        : "MOD",
      72,
      24
    );

    const rowY = [
      61,
      96,
      131
    ];

    abilityNames.forEach(
      (abilityName, index) => {
        const ability =
          pc.abilities?.[abilityName] || {
            score: 10,
            modifier: 0
          };

        const save =
          pc.abilitySaves?.[abilityName] ??
          ability.save ??
          ability.modifier ??
          0;

        // Ability name.
        ctx.fillStyle =
          abilityText;

        ctx.textAlign =
          "left";

        ctx.font =
          "bold 18px Arial";

        ctx.fillText(
          abilityName,
          12,
          rowY[index]
        );

        // Ability score.
        ctx.fillStyle =
          abilityText;

        ctx.textAlign =
          "center";

        ctx.font =
          "bold 22px Arial";

        ctx.fillText(
          String(
            ability.score ?? 10
          ),
          74,
          rowY[index]
        );

        // Modifier or saving throw.
        ctx.fillStyle =
          resultText;

        ctx.textAlign =
          "center";

        ctx.font =
          "bold 22px Arial";

        ctx.fillText(
          signedModifier(
            showSaves
              ? save
              : ability.modifier
          ),
          116,
          rowY[index]
        );

        if (index < 2) {
          ctx.strokeStyle =
            "rgba(41, 38, 36, 0.16)";

          ctx.lineWidth = 1;

          ctx.beginPath();

          ctx.moveTo(
            10,
            rowY[index] + 10
          );

          ctx.lineTo(
            134,
            rowY[index] + 10
          );

          ctx.stroke();
        }
      }
    );

    ctx.textAlign =
      "center";
  }

  if (page === "reference1") {
    drawReferencePage([
      [
        "SPELL DC",
        pc.spellSaveDc || "—"
      ],
      [
        "PB",
        pc.proficiencyBonus != null
          ? signedModifier(
              pc.proficiencyBonus
            )
          : "—"
      ],
      [
        "GRAB. DC",
        pc.grappleDc ?? "—"
      ]
    ]);
  } else if (page === "reference2") {
    drawReferencePage([
      [
        "DARK VIS.",
        pc.darkvision ?? "—"
      ],
      [
        "PERCEP.",
        pc.passivePerception ?? "—"
      ],
      [
        "INSIGHT",
        pc.passiveInsight ?? "—"
      ]
    ]);
  } else if (
    page === "abilities1" ||
    page === "abilities1Save"
  ) {
    drawAbilityTable(
      [
        "STR",
        "DEX",
        "CON"
      ],
      page === "abilities1Save"
    );
  } else if (
    page === "abilities2" ||
    page === "abilities2Save"
  ) {
    drawAbilityTable(
      [
        "INT",
        "WIS",
        "CHA"
      ],
      page === "abilities2Save"
    );
  } else if (
    hp <= 0 &&
    maxHp > 0
  ) {
    drawPcName();

    const successes =
      Math.max(
        0,
        Math.min(
          3,
          Number(
            pc.deathSaveInfo
              ?.successCount || 0
          )
        )
      );

    const failures =
      Math.max(
        0,
        Math.min(
          3,
          Number(
            pc.deathSaveInfo
              ?.failCount || 0
          )
        )
      );

    const status =
      failures >= 3
        ? "DEAD"
        : successes >= 3
          ? "STABLE"
          : "DOWNED";

    ctx.fillStyle =
      failures >= 3
        ? "#A43030"
        : successes >= 3
          ? "#356E96"
          : "#8A621E";

    ctx.textAlign =
      "center";

    ctx.font =
      "bold 18px Arial";

    ctx.fillText(
      status,
      72,
      37
    );

    ctx.font =
      "bold 20px Arial";

    ctx.fillStyle =
      "#327A45";

    ctx.fillText(
      "✓",
      28,
      62
    );

    ctx.fillStyle =
      "#A43030";

    ctx.fillText(
      "✕",
      28,
      89
    );

    [0, 1, 2].forEach(index => {
      const x =
        56 + index * 27;

      drawDeathCircle(
        x,
        56,
        index < successes,
        "#327A45"
      );

      drawDeathCircle(
        x,
        83,
        index < failures,
        "#A43030"
      );
    });

    drawFooter();
  } else {
    drawPcName();

    const pct =
      maxHp > 0
        ? Math.max(
            0,
            Math.min(
              1,
              hp / maxHp
            )
          )
        : 0;

    let hpColor =
      "#3F8A52";

    if (pct < 0.25) {
      hpColor =
        "#A43030";
    } else if (pct < 0.5) {
      hpColor =
        "#B6622C";
    } else if (pct < 0.75) {
      hpColor =
        "#9B751E";
    }

    ctx.fillStyle =
      "#CFC6B9";

    ctx.beginPath();

    ctx.roundRect(
      8,
      24,
      128,
      23,
      11
    );

    ctx.fill();

    ctx.fillStyle =
      hpColor;

    ctx.beginPath();

    ctx.roundRect(
      8,
      24,
      Math.max(
        6,
        Math.round(
          128 * pct
        )
      ),
      23,
      11
    );

    ctx.fill();

    if (tempHp > 0) {
      ctx.strokeStyle =
        "#357D98";

      ctx.lineWidth = 3;

      ctx.beginPath();

      ctx.roundRect(
        6,
        22,
        132,
        27,
        13
      );

      ctx.stroke();
    }

    ctx.fillStyle =
      darkText;

    ctx.textAlign =
      "center";

    ctx.font =
      "bold 30px Arial";

    ctx.fillText(
      `${hp}/${maxHp}`,
      72,
      82
    );

    if (tempHp > 0) {
      ctx.fillStyle =
        "#286B83";

      ctx.font =
        "bold 12px Arial";

      ctx.fillText(
        `+${tempHp} TEMP`,
        72,
        97
      );
    }

    drawFooter();
  }

  const pagePixel = {
    combat: 0,
    reference1: 1,
    reference2: 2,
    abilities1: 3,
    abilities2: 4,
    abilities1Save: 5,
    abilities2Save: 6
  };

  ctx.fillStyle =
    `rgba(${hp % 255}, ` +
    `${maxHp % 255}, ` +
    `${tempHp % 255}, 0.01)`;

  ctx.fillRect(
    pagePixel[page] ?? 0,
    0,
    1,
    1
  );

  return canvas.toDataURL(
    "image/png"
  );
}
// The once-a-second combat update (getCombatState) sends every PC's card
// images. Drawing them is the expensive part (a canvas and a PNG each, 7
// per PC), and a card only changes when one of the fields it shows changes,
// so the last image of each card is kept and reused until then. One entry
// per PC per card, kept on a window key so a script reload reuses it.
const AVTT_PLAYER_CARD_FIELDS = [
  "name", "hp", "maxHp", "tempHp", "armorClass", "speed", "darkvision",
  "abilities", "abilitySaves", "proficiencyBonus", "passivePerception",
  "passiveInsight", "spellSaveDc", "grappleDc", "deathSaveInfo"
];

window.__avttPlayerCardCache ??= new Map();

async function renderPlayerCardCached(pc, page = "combat") {
  const cache = window.__avttPlayerCardCache;
  const slot = `${pc?.id ?? pc?.name}|${page}`;
  const key = JSON.stringify(
    AVTT_PLAYER_CARD_FIELDS.map(field => pc?.[field] ?? null)
  );

  const cached = cache.get(slot);
  if (cached && cached.key === key) return cached.image;

  const image = await renderPlayerCard(pc, page);
  cache.set(slot, { key, image });
  return image;
}

function getInitiativeTrackerState() {
  const rows = [
    ...document.querySelectorAll(
      "#combat_area tr.CTToken"
    )
  ];

  const participants =
    rows.map((row, index) => {
      const initiativeInput =
        row.querySelector("input.init");

      const initiative =
        initiativeInput?.value !== ""
          ? Number(initiativeInput?.value)
          : null;

      return {
        index,

        name:
          row.getAttribute("data-name") ||
          "Unknown",

        tokenId:
          row.getAttribute("data-target") ||
          null,

        initiative:
          Number.isFinite(initiative)
            ? initiative
            : null,

        active:
          row.getAttribute(
            "data-current"
          ) === "1",

        type:
          row.hasAttribute("data-monster")
            ? "npc"
            : "pc"
      };
    });

  const activeIndex =
    participants.findIndex(
      participant =>
        participant.active
    );

  const roundInput =
    document.querySelector(
      "#round_number"
    );

  const round =
    Number(roundInput?.value);

  return {
    active:
      rows.length > 0,

    round:
      Number.isFinite(round)
        ? round
        : null,

    activeIndex,

    current:
      activeIndex >= 0
        ? participants[activeIndex]
        : null,

    participants
  };
}

async function getCombatState() {
  const selectedTokenId =
    typeof CURRENTLY_SELECTED_TOKENS !==
      "undefined" &&
    Array.isArray(CURRENTLY_SELECTED_TOKENS)
      ? CURRENTLY_SELECTED_TOKENS[0]
      : undefined;

  const selectedToken =
    TOKEN_OBJECTS?.[selectedTokenId];

  const pcByName = new Map(
    (window.pcs || []).map(pc => [
      pc.name,
      pc
    ])
  );

  const pcByCharacterId = new Map(
    (window.pcs || []).map(pc => [
      pc.characterId,
      pc
    ])
  );

  const pcs = Object.entries(
    TOKEN_OBJECTS || {}
  )
    .map(([tokenId, token]) => {
      const match =
        pcByCharacterId.get(
          token.options?.characterId
        ) ||
        pcByName.get(
          token.options?.name
        ) ||
        null;

      return tokenToState(
        tokenId,
        token,
        match
      );
    })
    .filter(token =>
      token.itemType === "pc" ||
      (
        token.itemType === "myToken" &&
        token.hp != null &&
        token.maxHp != null &&
        token.maxHp > 0
      )
    );

  for (const pc of pcs) {
    pc.cardImages = {
      combat:
        await renderPlayerCardCached(
          pc,
          "combat"
        ),

      reference1:
        await renderPlayerCardCached(
          pc,
          "reference1"
        ),

      reference2:
        await renderPlayerCardCached(
          pc,
          "reference2"
        ),

      abilities1:
        await renderPlayerCardCached(
          pc,
          "abilities1"
        ),

      abilities2:
        await renderPlayerCardCached(
          pc,
          "abilities2"
        ),

      abilities1Save:
        await renderPlayerCardCached(
          pc,
          "abilities1Save"
        ),

      abilities2Save:
        await renderPlayerCardCached(
          pc,
          "abilities2Save"
        )
    };

    pc.cardImage =
      pc.cardImages.combat;
  }

  const selectedMatch = selectedToken
    ? (
        pcByCharacterId.get(
          selectedToken.options?.characterId
        ) ||
        pcByName.get(
          selectedToken.options?.name
        ) ||
        null
      )
    : null;

  const selectedTokenState =
    selectedToken
      ? tokenToState(
          selectedTokenId,
          selectedToken,
          selectedMatch
        )
      : null;

  if (selectedTokenState) {
    selectedTokenState.cardImages = {
      combat:
        await renderPlayerCardCached(
          selectedTokenState,
          "combat"
        ),

      reference1:
        await renderPlayerCardCached(
          selectedTokenState,
          "reference1"
        ),

      reference2:
        await renderPlayerCardCached(
          selectedTokenState,
          "reference2"
        ),

      abilities1:
        await renderPlayerCardCached(
          selectedTokenState,
          "abilities1"
        ),

      abilities2:
        await renderPlayerCardCached(
          selectedTokenState,
          "abilities2"
        ),

      abilities1Save:
        await renderPlayerCardCached(
          selectedTokenState,
          "abilities1Save"
        ),

      abilities2Save:
        await renderPlayerCardCached(
          selectedTokenState,
          "abilities2Save"
        )
    };

    selectedTokenState.cardImage =
      selectedTokenState.cardImages.combat;
  }

  return {
    selected: Boolean(selectedToken),
    selectedToken: selectedTokenState,
    pcs,

    initiativeTracker:
      getInitiativeTrackerState(),

    time: Date.now()
  };
}

// Preset and My Tokens lists for the Stream Deck plugin's Refresh buttons
// (it reads them from the bridge). Checked every 2 seconds, but a list is
// only sent when it changed since it was last sent — plus all of them once
// a minute, in case the bridge restarted and lost them. (It used to send
// all four every 2 seconds: ~7,200 requests an hour, nearly all unchanged.)
// The interval is kept on a window key so reloading this script can't
// start a second one.
const AVTT_PRESET_SYNC_INTERVAL_KEY = "__avttPresetSyncInterval";

// AboveVTT's journal entries and handouts for the Stream Deck's Open
// Journal / Handout dropdown: id, title and folder path ("Chapter/Sub"),
// sorted by path. Stat blocks are left out. Titles only, so it's small.
function avttJournalNoteList() {
  const journal = window.JOURNAL;
  const notes =
    journal?.notes && typeof journal.notes === "object"
      ? journal.notes
      : {};
  const chapters = Array.isArray(journal?.chapters) ? journal.chapters : [];

  const chapterOf = {};
  chapters.forEach(chapter => {
    (Array.isArray(chapter?.notes) ? chapter.notes : []).forEach(id => {
      chapterOf[id] = chapter;
    });
  });

  const folderPath = chapter => {
    const names = [];
    const seen = new Set();
    while (chapter && !seen.has(chapter.id)) {
      seen.add(chapter.id);
      names.unshift(String(chapter.title || "").trim() || "Untitled");
      chapter = chapter.parentID
        ? chapters.find(c => c.id === chapter.parentID)
        : null;
    }
    return names.join("/");
  };

  return Object.entries(notes)
    .filter(([, note]) => note && note.statBlock !== true)
    .map(([id, note]) => {
      const title =
        String(note.title || "").replace(/[\r\n]+/g, " ").trim() || "Untitled";
      const folder = folderPath(chapterOf[id]);
      return {
        id: String(id),
        title,
        folder,
        path: folder ? `${folder}/${title}` : title,
        player: Boolean(note.player)
      };
    })
    .sort((a, b) => a.path.localeCompare(b.path));
}
const AVTT_PRESET_RESEND_MS = 60000;
const avttLastSentPresets = {};
let avttLastFullPresetSend = 0;

window.clearInterval(window[AVTT_PRESET_SYNC_INTERVAL_KEY]);
window[AVTT_PRESET_SYNC_INTERVAL_KEY] = window.setInterval(async () => {
  try {
    const auraPresets = JSON.parse(
      localStorage.getItem("AURA_PRESETS") || "[]"
    );

    const lightPresets = JSON.parse(
      localStorage.getItem("LOS_PRESETS") || "[]"
    );

    const animationPresets = JSON.parse(
      localStorage.getItem("ANIMATION_PRESETS") || "[]"
    );

    const myTokens = (
      window.tokenListItems || []
    )
      .filter(item =>
        item?.type === "myToken"
      )
      .map(item => ({
        id: String(item.id || ""),
        name: String(item.name || ""),
        type: String(item.type || "myToken"),
        folderPath: String(item.folderPath || ""),
        path:
          typeof item.fullPath === "function"
            ? String(item.fullPath() || "")
            : [
                String(item.folderPath || "")
                  .replace(/\/$/, ""),
                String(item.name || "")
              ]
                .filter(Boolean)
                .join("/"),
        image: String(item.image || "")
      }))
      .filter(item =>
        item.name &&
        item.path
      )
      .sort((a, b) =>
        a.path.localeCompare(b.path)
      );

    const journalNotes = avttJournalNoteList();

    const resendAll =
      Date.now() - avttLastFullPresetSend >= AVTT_PRESET_RESEND_MS;

    const lists = [
      ["aura-presets", { presets: auraPresets }],
      ["light-presets", { presets: lightPresets }],
      ["animation-presets", { presets: animationPresets }],
      ["my-tokens", { tokens: myTokens }],
      ["journal-notes", { notes: journalNotes }]
    ];

    await Promise.all(
      lists.map(async ([path, payload]) => {
        const body = JSON.stringify(payload);

        if (!resendAll && avttLastSentPresets[path] === body) return;

        const response = await fetch(`http://localhost:3000/${path}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body
        });

        // Remembered only once the bridge has it, so a failed send is
        // tried again on the next check.
        if (response.ok) avttLastSentPresets[path] = body;
      })
    );

    if (resendAll) avttLastFullPresetSend = Date.now();
  } catch (err) {
    // Bridge may be offline; ignore (the next check tries again).
  }
}, 2000);

const AVTT_COMBAT_STATE_INTERVAL_KEY =
  "__avttCombatStateInterval";

async function sendCombatStateToBridge() {
  // Auto Remove for condition timers hooks AboveVTT's combat tracker once
  // it has loaded (a check of one flag after that).
  avttInstallConditionAutoRemove();
  // Info boxes for AboveVTT's statuses (a check of one flag after that).
  avttAddStatusDescriptions();
  try {
    const combatState =
      await getCombatState();

    window.postMessage(
      {
        type: "AVTT_COMBAT_STATE",
        combatState
      },
      "*"
    );
  } catch (error) {
    console.warn(
      "Combat state error:",
      error
    );
  }
}

function startCombatStateSender() {
  const existingInterval =
    window[
      AVTT_COMBAT_STATE_INTERVAL_KEY
    ];

  if (existingInterval) {
    window.clearInterval(
      existingInterval
    );
  }

  sendCombatStateToBridge();

  window[
    AVTT_COMBAT_STATE_INTERVAL_KEY
  ] = window.setInterval(
    sendCombatStateToBridge,
    1000
  );

  console.log(
    "AVTT combat-state sender started."
  );
}

startCombatStateSender();

// Feats, attuned items, and spells/slots aren't part of AboveVTT's
// already-loaded window.pcs data — getting them means a real network
// call to D&D Beyond's character API per PC (via avttDdbCharacterRequest,
// the same authenticated request helper AboveVTT itself uses). Unlike
// the once-a-second combat-state sync above (which only reads local
// data), this is real external traffic, so it runs on its own much
// slower interval and caches results for tokenToState() to read
// synchronously — see AVTT_CHARACTER_DETAILS_REFRESH_MS below.
const AVTT_CHARACTER_DETAILS_INTERVAL_KEY =
  "__avttCharacterDetailsInterval";

const AVTT_CHARACTER_DETAILS_REFRESH_MS = 45000;

window.__avttCharacterDetailsCache =
  window.__avttCharacterDetailsCache ||
  {};

// D&D Beyond doesn't store slot maximums: character.spellSlots and
// character.pactMagic only say how many slots have been `used` per
// level (`available` is always 0). The maximums have to be worked
// out from each class's spellRules table instead.

// Standard 5e multiclass spellcaster table: index = combined caster
// level (1-20), value = max slots for spell levels 1-9.
const AVTT_MULTICLASS_SPELL_SLOTS = [
  null,
  [2, 0, 0, 0, 0, 0, 0, 0, 0],
  [3, 0, 0, 0, 0, 0, 0, 0, 0],
  [4, 2, 0, 0, 0, 0, 0, 0, 0],
  [4, 3, 0, 0, 0, 0, 0, 0, 0],
  [4, 3, 2, 0, 0, 0, 0, 0, 0],
  [4, 3, 3, 0, 0, 0, 0, 0, 0],
  [4, 3, 3, 1, 0, 0, 0, 0, 0],
  [4, 3, 3, 2, 0, 0, 0, 0, 0],
  [4, 3, 3, 3, 1, 0, 0, 0, 0],
  [4, 3, 3, 3, 2, 0, 0, 0, 0],
  [4, 3, 3, 3, 2, 1, 0, 0, 0],
  [4, 3, 3, 3, 2, 1, 0, 0, 0],
  [4, 3, 3, 3, 2, 1, 1, 0, 0],
  [4, 3, 3, 3, 2, 1, 1, 0, 0],
  [4, 3, 3, 3, 2, 1, 1, 1, 0],
  [4, 3, 3, 3, 2, 1, 1, 1, 0],
  [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1]
];

function classCanCastSpells(
  characterClass
) {
  return Boolean(
    characterClass?.definition
      ?.canCastSpells ||
    characterClass?.subclassDefinition
      ?.canCastSpells
  );
}

// Returns { regular, pact }: arrays of max slots for spell levels
// 1-9. Warlocks are kept out of the regular pool because Pact Magic
// is separate from (and doesn't add to) multiclass caster level.
function computeSpellSlotMaximums(
  classes
) {
  const casters = (
    Array.isArray(classes)
      ? classes
      : []
  ).filter(classCanCastSpells);

  const isPactClass = characterClass =>
    characterClass.definition?.name ===
    "Warlock";

  const spellClasses =
    casters.filter(
      characterClass =>
        !isPactClass(characterClass)
    );

  const pactClasses =
    casters.filter(isPactClass);

  const ownTableRow =
    characterClass =>
      characterClass.definition
        ?.spellRules
        ?.levelSpellSlots?.[
          characterClass.level
        ] || [];

  let regular = [];

  if (spellClasses.length === 1) {
    // Single caster class: its own table already has the answer.
    regular =
      ownTableRow(spellClasses[0]);
  } else if (spellClasses.length > 1) {
    const casterLevel =
      spellClasses.reduce(
        (total, characterClass) => {
          const rules =
            characterClass.definition
              ?.spellRules || {};

          const divisor =
            Number(
              rules
                .multiClassSpellSlotDivisor
            ) || 0;

          if (divisor <= 0) {
            return total;
          }

          const share =
            Number(
              characterClass.level
            ) / divisor;

          // Rounding 2 = round up (Paladin, Ranger, Artificer);
          // 1 = round down.
          return (
            total +
            (rules
              .multiClassSpellSlotRounding ===
            2
              ? Math.ceil(share)
              : Math.floor(share))
          );
        },
        0
      );

    regular =
      AVTT_MULTICLASS_SPELL_SLOTS[
        Math.min(casterLevel, 20)
      ] || [];
  }

  const pact =
    pactClasses.length
      ? ownTableRow(pactClasses[0])
      : [];

  return {
    regular,
    pact
  };
}

// Combines max slots (from computeSpellSlotMaximums) with D&D
// Beyond's per-level `used` counts into { level, used, available }
// entries, so `used + available` is the real maximum.
function buildSpellSlotList(
  maximums,
  usedEntries
) {
  const usedByLevel = new Map(
    (Array.isArray(usedEntries)
      ? usedEntries
      : []
    ).map(entry => [
      Number(entry?.level),
      Number(entry?.used) || 0
    ])
  );

  return maximums
    .map((max, index) => {
      const level = index + 1;

      const total =
        Number(max) || 0;

      const used = Math.min(
        usedByLevel.get(level) || 0,
        total
      );

      return {
        level,
        used,
        available: total - used
      };
    })
    .filter(entry =>
      entry.used + entry.available >
        0
    );
}

const AVTT_SAVE_ABILITY_ABBREVIATIONS = {
  strength: "STR",
  dexterity: "DEX",
  constitution: "CON",
  intelligence: "INT",
  wisdom: "WIS",
  charisma: "CHA"
};

// Ability-score ids D&D Beyond uses in a modifier's `statId`.
const AVTT_STAT_ABBREVIATIONS_BY_ID = {
  1: "STR",
  2: "DEX",
  3: "CON",
  4: "INT",
  5: "WIS",
  6: "CHA"
};

// Advantage/disadvantage and bonuses on saving throws, as short
// display lines like "Advantage on CON saving throws that you make
// to maintain Concentration" or "+1 to all saving throws". Reads
// character.modifiers, which D&D Beyond groups by source (race,
// class, feat, item, ...). Proficiencies are deliberately left out.
// Some "+X mod" bonuses (e.g. a Paladin's Aura of Protection) are
// scoped to a radius that's tied to the granting class feature's
// own level-scaling data, not to the modifier itself (its
// `restriction` is empty). D&D Beyond already resolves that scaling
// for the character's current level (e.g. Aura of Protection is 10
// ft. normally, but a level-18+ Paladin's aura is already reported
// as 30 ft. here) — read the resolved value rather than hardcode it.
function findComponentLevelScaleFeet(
  character,
  componentId
) {
  for (const characterClass of
    character.classes || []
  ) {
    const feature = (
      characterClass.classFeatures ||
      []
    ).find(
      entry =>
        entry?.definition?.id ===
          componentId ||
        entry?.componentId ===
          componentId
    );

    const feet = Number(
      feature?.levelScale?.fixedValue
    );

    if (
      Number.isFinite(feet) &&
      feet > 0
    ) {
      return feet;
    }
  }

  return null;
}

// overriddenAbilities (STR/DEX/CON/INT/WIS/CHA -> {score, modifier})
// is the SAME already-computed ability data used for the ability
// tables/grapple DC elsewhere on the card — reused here rather than
// re-deriving a modifier from raw stats, which would mean
// reimplementing D&D Beyond's own ability-score rules (racial
// bonuses, ASIs, item bonuses, overrides) a second time.
function buildSaveModifierList(
  character,
  overriddenAbilities
) {
  const inventoryByDefinitionId =
    new Map(
      (character.inventory || []).map(
        item => [
          item?.definition?.id,
          item
        ]
      )
    );

  const lowerFirst = text =>
    text.charAt(0).toLowerCase() +
    text.slice(1);

  // One entry per (type, restriction, general-or-per-ability), so
  // abilities sharing a restriction collapse into one line.
  const grouped = new Map();

  Object.entries(
    character.modifiers || {}
  ).forEach(([source, modifiers]) => {
    if (
      source === "condition" ||
      !Array.isArray(modifiers)
    ) {
      return;
    }

    modifiers.forEach(modifier => {
      const isBonus =
        modifier?.type === "bonus";

      if (
        modifier?.type !==
          "advantage" &&
        modifier?.type !==
          "disadvantage" &&
        !isBonus
      ) {
        return;
      }

      if (modifier.isGranted === false) {
        return;
      }

      const match = String(
        modifier.subType || ""
      ).match(
        /^(?:(\w+)-)?saving-throws$/
      );

      if (!match) {
        return;
      }

      // A bonus is either a flat number ("+1") or "your <ability>
      // modifier" (e.g. Aura of Protection, via statId). Skip any
      // bonus that has neither, since there'd be nothing to show.
      // Flat bonuses that share a scope are summed (two +1 sources
      // stack to +2); "+X (CHA mod)" style ones show the character's
      // actual current modifier, not just the ability's name.
      let amount = "";
      let flatValue = 0;
      let radiusFeet = null;

      if (isBonus) {
        const flat = Number(
          modifier.value ??
          modifier.fixedValue
        );

        const statAbbreviation =
          AVTT_STAT_ABBREVIATIONS_BY_ID[
            modifier.statId
          ];

        if (flat) {
          flatValue = flat;
        } else if (statAbbreviation) {
          const actualModifier =
            overriddenAbilities?.[
              statAbbreviation
            ]?.modifier;

          amount =
            Number.isFinite(
              actualModifier
            )
              ? `${
                  actualModifier >= 0
                    ? "+"
                    : ""
                }${actualModifier} (${statAbbreviation} mod)`
              : `+${statAbbreviation} mod`;

          radiusFeet =
            findComponentLevelScaleFeet(
              character,
              modifier.componentId
            );
        } else {
          return;
        }
      }

      // Item modifiers are listed even when the item isn't in use,
      // so only count items that are equipped (and attuned, if the
      // item needs attunement).
      if (source === "item") {
        const item =
          inventoryByDefinitionId.get(
            modifier.componentId
          );

        if (
          !item?.equipped ||
          (item.definition?.canAttune &&
            !item.isAttuned)
        ) {
          return;
        }
      }

      const restriction =
        String(
          modifier.restriction || ""
        )
          .trim()
          .replace(/\.$/, "");

      const abilityKey = match[1];

      // Flat numeric bonuses (e.g. "+1") key by the SPECIFIC
      // ability when there is one, so a magic item that grants "+1
      // to each of the six saves" — six separate per-ability
      // modifiers in D&D Beyond's data, not one general modifier —
      // doesn't get its six +1's summed into a meaningless +6. Only
      // genuine same-ability stacking (two sources both boosting,
      // say, STR) should add together. Advantage/disadvantage (and
      // "+X mod" style bonuses, which have no numeric total to
      // protect) keep the old behavior: abilities sharing a
      // restriction group into one entry regardless of which
      // ability, since there's nothing to accidentally sum.
      const groupKey =
        `${modifier.type}|` +
        `${flatValue ? "flat" : amount}|` +
        `${restriction}|` +
        (
          flatValue
            ? abilityKey ||
              "__general__"
            : abilityKey
              ? "ability"
              : "general"
        );

      if (!grouped.has(groupKey)) {
        grouped.set(groupKey, {
          type: modifier.type,
          amount,
          flatTotal: 0,
          restriction,
          radiusFeet,
          abilities: []
        });
      }

      grouped.get(groupKey).flatTotal +=
        flatValue;

      if (abilityKey) {
        const label =
          AVTT_SAVE_ABILITY_ABBREVIATIONS[
            abilityKey
          ] ||
          abilityKey
            .charAt(0)
            .toUpperCase() +
            abilityKey.slice(1);

        const entry =
          grouped.get(groupKey);

        if (
          !entry.abilities.includes(
            label
          )
        ) {
          entry.abilities.push(label);
        }
      }
    });
  });

  // Different abilities' flat-bonus entries were kept separate above
  // specifically so they couldn't be summed together. Now merge the
  // ones that genuinely share the same restriction and per-ability
  // amount into one display line (e.g. six separate "+1 to <ability>"
  // entries, one per ability, become a single "+1 to all saving
  // throws" line) — combining their ability names only, never their
  // numbers.
  const displayEntries = new Map();

  grouped.forEach(entry => {
    const isMergeableFlatBonus =
      entry.type === "bonus" &&
      entry.flatTotal !== 0;

    const mergeKey = isMergeableFlatBonus
      ? `${entry.type}|${entry.restriction}|${entry.flatTotal}`
      : `${entry.type}|${entry.restriction}|${entry.amount}|${entry.abilities.join(",")}`;

    if (!displayEntries.has(mergeKey)) {
      displayEntries.set(mergeKey, {
        ...entry,
        abilities: [...entry.abilities]
      });

      return;
    }

    const existing =
      displayEntries.get(mergeKey);

    entry.abilities.forEach(label => {
      if (
        !existing.abilities.includes(
          label
        )
      ) {
        existing.abilities.push(label);
      }
    });
  });

  return [
    ...new Set(
      [...displayEntries.values()].map(
        ({
          type,
          amount: statAmount,
          flatTotal,
          restriction,
          radiusFeet,
          abilities
        }) => {
          if (type === "bonus") {
            const amount =
              flatTotal
                ? flatTotal > 0
                  ? `+${flatTotal}`
                  : String(flatTotal)
                : statAmount;

            // Flat bonuses that cancel out (+1 and -1) leave
            // nothing to show.
            if (!amount) {
              return "";
            }

            // All six abilities sharing the same amount (see the
            // merge step above) means "all saving throws", same as
            // a genuinely general bonus — not a list of six names.
            const coversAllAbilities =
              abilities.length >=
              Object.keys(
                AVTT_SAVE_ABILITY_ABBREVIATIONS
              ).length;

            const target =
              abilities.length &&
              !coversAllAbilities
                ? abilities.join(", ")
                : "all";

            // A restriction that already starts with "saving
            // throws ..." supplies the noun itself.
            const line =
              /^saving throws/i.test(
                restriction
              )
                ? abilities.length
                  ? `${amount} to ${target} ${restriction}`
                  : `${amount} to ${restriction}`
                : restriction
                  ? `${amount} to ${target} saving throws ` +
                    lowerFirst(restriction)
                  : `${amount} to ${target} saving throws`;

            // Aura-of-Protection-style bonuses: the granting class
            // feature's own (already level-scaled) radius, appended
            // as a trailing note.
            return radiusFeet
              ? `${line} (${radiusFeet} ft. radius)`
              : line;
          }

          const verb =
            type === "advantage"
              ? "Advantage"
              : "Disadvantage";

          if (abilities.length) {
            const scope =
              `${verb} on ` +
              abilities.join(", ");

            // Some restrictions already start with "saving
            // throws that you make ...", so don't repeat it.
            return /^saving throws/i.test(
              restriction
            )
              ? `${scope} ${restriction}`
              : restriction
                ? `${scope} saving throws ` +
                  lowerFirst(restriction)
                : `${scope} saving throws`;
          }

          return restriction
            ? `${verb} ${lowerFirst(restriction)}`
            : `${verb} on all saving throws`;
        }
      )
    )
  ].filter(Boolean);
}

// D&D Beyond's activationType is a bare integer with no label of its
// own (unlike duration/range below, which already come as strings).
// This is the standard mapping used throughout the D&D Beyond API
// (the same one community sheet-importer tools rely on) rather than
// something specific to this extension.
const AVTT_SPELL_ACTIVATION_LABELS = {
  1: "Action",
  2: "No Action",
  3: "Reaction",
  4: "Bonus Action",
  5: "Minute",
  6: "Hour",
  7: "Special",
  8: "Round"
};

// "1 Action", "1 Bonus Action", "10 Minutes" — every label except
// "No Action" and "Special" is shown with its count from
// activationTime, matching D&D Beyond's own spell block wording.
function formatSpellCastingTime(
  activation
) {
  const label =
    AVTT_SPELL_ACTIVATION_LABELS[
      Number(activation?.activationType)
    ];

  if (!label) {
    return "";
  }

  const time = Number(
    activation?.activationTime
  );

  const takesCount = ![
    "No Action",
    "Special"
  ].includes(label);

  return takesCount &&
    Number.isFinite(time) &&
    time > 0
    ? `${time} ${label}${
        time === 1 ? "" : "s"
      }`
    : label;
}

// "Touch", "Self", "150 ft.", "Self (30-foot cone)" — range.origin
// is already a string from D&D Beyond ("Touch", "Self", "Ranged",
// "Sight", ...); only "Ranged" carries a separate numeric distance.
function formatSpellRange(range) {
  const origin = String(
    range?.origin || ""
  ).trim();

  const value = Number(
    range?.rangeValue
  );

  const hasValue =
    Number.isFinite(value) && value > 0;

  let base;

  if (!origin) {
    base = "";
  } else if (
    origin === "Ranged" &&
    hasValue
  ) {
    base = `${value} ft.`;
  } else if (
    (origin === "Self" ||
      origin === "Touch") &&
    !hasValue
  ) {
    base = origin;
  } else {
    base = hasValue
      ? `${origin} (${value} ft.)`
      : origin;
  }

  const aoeType = String(
    range?.aoeType || ""
  ).trim();

  const aoeValue = Number(
    range?.aoeValue
  );

  if (
    aoeType &&
    Number.isFinite(aoeValue) &&
    aoeValue > 0
  ) {
    const aoeText = `${aoeValue}-foot ${aoeType.toLowerCase()}`;

    return base
      ? `${base} (${aoeText})`
      : aoeText;
  }

  return base;
}

// "Concentration, up to 10 Minutes", "Instantaneous" — durationType
// and durationUnit are already strings from D&D Beyond.
function formatSpellDuration(
  duration
) {
  const type = String(
    duration?.durationType || ""
  ).trim();

  const unit = String(
    duration?.durationUnit || ""
  ).trim();

  const interval = Number(
    duration?.durationInterval
  );

  const hasInterval =
    Number.isFinite(interval) &&
    interval > 0 &&
    unit;

  const intervalText = hasInterval
    ? `${interval} ${unit}${
        interval === 1 ? "" : "s"
      }`
    : "";

  if (type === "Concentration") {
    return intervalText
      ? `Concentration, up to ${intervalText}`
      : "Concentration";
  }

  if (!type || type === "Instantaneous") {
    return type || intervalText;
  }

  return intervalText || type;
}

const AVTT_SPELL_COMPONENT_LETTERS = {
  1: "V",
  2: "S",
  3: "M"
};

// "V, S, M (a sprig of mistletoe)" — components is D&D Beyond's
// array of component codes (1=Verbal, 2=Somatic, 3=Material);
// componentsDescription is the material's own text, when there is
// one.
function formatSpellComponents(
  components,
  componentsDescription
) {
  const letters = (
    Array.isArray(components)
      ? components
      : []
  )
    .map(
      code =>
        AVTT_SPELL_COMPONENT_LETTERS[
          Number(code)
        ]
    )
    .filter(Boolean);

  const letterText =
    letters.join(", ");

  const material = String(
    componentsDescription || ""
  ).trim();

  return material
    ? `${letterText} (${material})`
    : letterText;
}

// Spells live in more than one place in D&D Beyond's response: the
// ones a class knows are in character.classSpells, but species
// spells, feat spells (e.g. Magic Initiate) and background spells
// are under character.spells.{race,feat,background} (and
// character.spells.class). The same spell can show up more than
// once (e.g. Blade Ward twice under race), so entries are merged by
// name + level. Spells granted by items (spells.item, e.g. Fly from
// an Instrument of the Bards) are included only while the item is
// equipped (and attuned, if it needs attunement) — the same rule
// buildSaveModifierList uses for item modifiers.
function collectKnownSpells(
  character
) {
  const asList = value =>
    Array.isArray(value)
      ? value
      : [];

  // classSpells groups this character's own classes only (matched
  // via characterClassId), not the game's full canonical list of
  // every class that can ever learn a given spell — a multiclass
  // Paladin/Warlock who knows Hex through both would show it granted
  // by both, but this can never say "also learnable by Sorcerer" if
  // neither of the character's own classes is one.
  const classNameById = new Map(
    asList(character.classes).map(
      characterClass => [
        characterClass?.id,
        String(
          characterClass?.definition
            ?.name || ""
        ).trim()
      ]
    )
  );

  const inventoryByDefinitionId =
    new Map(
      asList(character.inventory).map(
        item => [
          item?.definition?.id,
          item
        ]
      )
    );

  const itemSpells = asList(
    character.spells?.item
  ).flatMap(spell => {
    const item =
      inventoryByDefinitionId.get(
        spell?.componentId
      );

    if (
      !item?.equipped ||
      (item.definition?.canAttune &&
        !item.isAttuned)
    ) {
      return [];
    }

    return [{
      spell,
      className: "",
      itemName: String(
        item.definition?.name || ""
      ).trim()
    }];
  });

  const rawSpells = [
    ...asList(
      character.classSpells
    ).flatMap(group => {
      const className =
        classNameById.get(
          group?.characterClassId
        ) || "";

      return asList(
        group?.spells
      ).map(spell => ({
        spell,
        className
      }));
    }),

    ...asList(character.spells?.class),
    ...asList(character.spells?.race),
    ...asList(character.spells?.feat),
    ...asList(
      character.spells?.background
    ),
    ...itemSpells
  ].map(entry =>
    // The four extra buckets above are bare spell objects, not yet
    // wrapped like the classSpells ones — normalize them here so
    // every entry has the same { spell, className } shape. Their
    // granting class isn't known (they're not tied to a
    // characterClassId the way classSpells groups are).
    entry?.spell ? entry : {
      spell: entry,
      className: ""
    }
  );

  const merged = new Map();

  rawSpells.forEach(({
    spell,
    className,
    itemName
  }) => {
    const name = String(
      spell?.definition?.name || ""
    ).trim();

    if (!name) {
      return;
    }

    const level = Number(
      spell?.definition?.level ?? 0
    );

    const key =
      `${name.toLowerCase()}|${level}`;

    const existing =
      merged.get(key);

    const concentration = Boolean(
      spell?.definition?.concentration
    );

    const ritual = Boolean(
      spell?.definition?.ritual
    );

    if (existing) {
      existing.prepared =
        existing.prepared ||
        Boolean(spell?.prepared);

      existing.concentration =
        existing.concentration ||
        concentration;

      existing.ritual =
        existing.ritual || ritual;

      if (className) {
        existing.classes.add(
          className
        );
      }

      if (itemName) {
        existing.items.add(itemName);
      }

      return;
    }

    const definition =
      spell?.definition || {};

    const saveAbility =
      AVTT_STAT_ABBREVIATIONS_BY_ID[
        Number(
          definition.saveDcAbilityId
        )
      ];

    merged.set(key, {
      name,
      level,
      prepared:
        Boolean(spell?.prepared),
      concentration,
      ritual,

      school: String(
        definition.school || ""
      ).trim(),

      castingTime:
        formatSpellCastingTime(
          definition.activation
        ),

      range: formatSpellRange(
        definition.range
      ),

      duration: formatSpellDuration(
        definition.duration
      ),

      components:
        formatSpellComponents(
          definition.components,
          definition
            .componentsDescription
        ),

      requiresSavingThrow: Boolean(
        definition.requiresSavingThrow
      ),

      saveAbility:
        saveAbility || "",

      requiresAttackRoll: Boolean(
        definition.requiresAttackRoll
      ),

      // Raw HTML, same as D&D Beyond's own spell description — the
      // popup renders it as-is rather than stripping it to plain
      // text, since it's already meant to be read as formatted rules
      // text (paragraphs, bold terms, etc.).
      description: String(
        definition.description || ""
      ),

      // Which of THIS character's own classes granted the spell —
      // not the game's full canonical list of every class that can
      // learn it (see the comment above rawSpells). A Set while
      // merging, since a multiclass character can gain the same
      // spell from more than one of their own classes.
      classes: new Set(
        className ? [className] : []
      ),

      // Which equipped item(s) grant the spell, e.g. ["Mandolin"],
      // kept apart from classes so the popup never labels an item
      // as a class.
      items: new Set(
        itemName ? [itemName] : []
      )
    });
  });

  return [...merged.values()].map(
    spell => ({
      ...spell,
      classes: [...spell.classes].sort(),
      items: [...spell.items].sort()
    })
  );
}

// Each feat as { name, tags }. The tags come from the feat's
// definition.categories (e.g. "Origin", "General", and internal
// ones like "__DISGUISE_FEAT") and let the tracker order, label
// and hide feats without hard-coding every name.
function buildFeatDetails(
  character
) {
  return (
    Array.isArray(character.feats)
      ? character.feats
      : []
  )
    .map(feat => ({
      name: String(
        feat?.definition?.name ||
        feat?.name ||
        ""
      ).trim(),

      tags: (
        Array.isArray(
          feat?.definition
            ?.categories
        )
          ? feat.definition.categories
          : []
      )
        .map(category =>
          String(
            category?.tagName || ""
          ).trim()
        )
        .filter(Boolean)
    }))
    .filter(feat => feat.name);
}

// "Fighter 11", or "Wizard 10 / Cleric 1" for a multiclass
// character, in character.classes' order. A class with no name
// (shouldn't normally happen) is skipped rather than shown as
// "Unknown 11".
function buildClassAndLevelLabel(
  classes
) {
  return (
    Array.isArray(classes)
      ? classes
      : []
  )
    .map(characterClass => {
      const name = String(
        characterClass?.definition
          ?.name || ""
      ).trim();

      const level = Number(
        characterClass?.level
      );

      return name &&
        Number.isFinite(level)
        ? `${name} ${level}`
        : "";
    })
    .filter(Boolean)
    .join(" / ");
}

// The Class Features box's own subtitle — "Rogue - Arcane Trickster
// 8", or just "Rogue 8" before a subclass is picked yet. Same
// per-class "name level" shape as buildClassAndLevelLabel, with the
// subclass folded in when there is one; a multiclass character gets
// one of these per class, joined the same "/" way.
function buildClassFeatureSubtitle(
  classes
) {
  return (
    Array.isArray(classes)
      ? classes
      : []
  )
    .map(characterClass => {
      const name = String(
        characterClass?.definition
          ?.name || ""
      ).trim();

      const subclassName = String(
        characterClass
          ?.subclassDefinition
          ?.name || ""
      ).trim();

      const level = Number(
        characterClass?.level
      );

      if (
        !name ||
        !Number.isFinite(level)
      ) {
        return "";
      }

      return subclassName
        ? `${name} - ${subclassName} ${level}`
        : `${name} ${level}`;
    })
    .filter(Boolean)
    .join(" / ");
}

// "Human", "Leonin", "Hill Dwarf" (subrace name folded in by D&D
// Beyond itself) — race.fullName already accounts for subraces, so
// it's used directly rather than assembling base + subrace by hand.
// baseName is only a fallback for the rare shape where fullName is
// missing.
function buildSpeciesLabel(race) {
  return String(
    race?.fullName ||
    race?.baseName ||
    ""
  ).trim();
}

// Every class feature the character actually has, across all of
// their classes — name + full description, same as feats/racial
// traits already carry, so the tracker's popup can render this
// directly without needing to look anything up externally.
// hideInSheet mirrors D&D Beyond's own "don't show this on the
// sheet" flag; deduped by name since a feature name can legitimately
// repeat (e.g. "Ability Score Improvement" from two different
// classes on a multiclass character) without needing two identical
// entries in the list.
function buildClassFeatureDetails(
  classes
) {
  const seen = new Set();
  const details = [];

  (Array.isArray(classes)
    ? classes
    : []
  ).forEach(characterClass => {
    // classFeatures lists the class's ENTIRE progression up to 20th
    // level up front, not just what's currently unlocked — each
    // feature's own definition.requiredLevel is what actually gates
    // it, checked against this class entry's own current level (not
    // total character level, since a multiclass character has one
    // level value per class).
    const classLevel = Number(
      characterClass?.level
    ) || 0;

    (Array.isArray(
      characterClass?.classFeatures
    )
      ? characterClass.classFeatures
      : []
    ).forEach(feature => {
      const definition =
        feature?.definition || {};

      const name = String(
        definition.name || ""
      ).trim();

      const requiredLevel =
        Number(
          definition.requiredLevel
        ) || 0;

      if (
        !name ||
        definition.hideInSheet ||
        seen.has(name) ||
        requiredLevel > classLevel
      ) {
        return;
      }

      seen.add(name);

      details.push({
        name,
        description: String(
          definition.description || ""
        )
      });
    });
  });

  return details;
}

// Same idea as buildClassFeatureDetails, for the character's
// species/racial traits instead.
function buildSpeciesTraitDetails(
  race
) {
  const seen = new Set();
  const details = [];

  (Array.isArray(race?.racialTraits)
    ? race.racialTraits
    : []
  ).forEach(trait => {
    const definition =
      trait?.definition || {};

    const name = String(
      definition.name || ""
    ).trim();

    if (
      !name ||
      definition.hideInSheet ||
      seen.has(name)
    ) {
      return;
    }

    seen.add(name);

    details.push({
      name,
      description: String(
        definition.description || ""
      )
    });
  });

  return details;
}

// The character's own background — name plus a full write-up of its
// rules (skill/tool proficiencies, equipment, granted feat/feature,
// and flavor text). D&D Beyond normally bakes all of that into one
// `description` HTML blob, which is used as-is when present. A
// background can be homebrew-renamed on the sheet, though (seen
// live: "Charlatan II" instead of the real "Charlatan"), and in that
// case `description` is often blank — this rebuilds the same
// structure from the separate fields D&D Beyond still fills in even
// then (skillProficienciesDescription, toolProficienciesDescription,
// equipmentDescription, featureName, shortDescription) instead of
// falling back to just the short flavor blurb alone.
function buildBackgroundDetails(
  background
) {
  const definition =
    background?.definition;

  const name = String(
    definition?.name || ""
  ).trim();

  if (!name) {
    return null;
  }

  const description = String(
    definition.description || ""
  ).trim();

  return {
    name,

    description:
      description ||
      buildBackgroundFallbackDescription(
        definition
      )
  };
}

function buildBackgroundFallbackDescription(
  definition
) {
  const parts = [];

  if (definition.skillProficienciesDescription) {
    parts.push(
      `<p><strong>Skill Proficiencies:</strong> ${definition.skillProficienciesDescription}</p>`
    );
  }

  if (definition.toolProficienciesDescription) {
    parts.push(
      `<p><strong>Tool Proficiencies:</strong> ${definition.toolProficienciesDescription}</p>`
    );
  }

  if (definition.languagesDescription) {
    parts.push(
      `<p><strong>Languages:</strong> ${definition.languagesDescription}</p>`
    );
  }

  if (definition.equipmentDescription) {
    parts.push(
      `<p><strong>Equipment:</strong> ${definition.equipmentDescription}</p>`
    );
  }

  if (definition.featureName) {
    const label = definition.featureIsFeat
      ? "Feat"
      : "Feature";

    parts.push(
      `<p><strong>${label}:</strong> ${definition.featureName}</p>`
    );
  }

  if (definition.shortDescription) {
    parts.push(
      String(definition.shortDescription)
    );
  }

  return parts.join("");
}

async function fetchCharacterDetails(
  characterId
) {
  const result =
    await avttDdbCharacterRequest({
      url:
        "https://character-service.dndbeyond.com/character/v5/character/" +
        characterId,

      method: "GET"
    });

  const character =
    JSON.parse(result.responseText)
      ?.data;

  if (!character) {
    return null;
  }

  const feats = (
    character.feats || []
  )
    .map(feat =>
      String(
        feat?.definition?.name ||
        feat?.name ||
        ""
      ).trim()
    )
    .filter(Boolean);

  const attunedItems = (
    character.inventory || []
  )
    .filter(item => item?.isAttuned)
    .map(item =>
      String(
        item?.definition?.name || ""
      ).trim()
    )
    .filter(Boolean);

  const knownSpells =
    collectKnownSpells(character);

  const slotMaximums =
    computeSpellSlotMaximums(
      character.classes
    );

  return {
    feats,
    featDetails:
      buildFeatDetails(character),
    attunedItems,
    knownSpells,

    spellSlots:
      buildSpellSlotList(
        slotMaximums.regular,
        character.spellSlots
      ),

    pactMagic:
      buildSpellSlotList(
        slotMaximums.pact,
        character.pactMagic
      ),

    saveModifiers:
      buildSaveModifierList(
        character
      ),

    classAndLevel:
      buildClassAndLevelLabel(
        character.classes
      ),

    species:
      buildSpeciesLabel(
        character.race
      ),

    classFeatureDetails:
      buildClassFeatureDetails(
        character.classes
      ),

    classFeatureSubtitle:
      buildClassFeatureSubtitle(
        character.classes
      ),

    speciesTraitDetails:
      buildSpeciesTraitDetails(
        character.race
      ),

    backgroundDetails:
      buildBackgroundDetails(
        character.background
      )
  };
}

async function refreshAllCharacterDetails() {
  const characterIds = [
    ...new Set(
      (window.pcs || [])
        .map(pc => pc.characterId)
        .filter(Boolean)
    )
  ];

  // Sequential, not Promise.all — this is hitting D&D Beyond's real
  // API rather than our own bridge, so there's no reason to burst
  // several requests at once.
  for (const characterId of characterIds) {
    try {
      const details =
        await fetchCharacterDetails(
          characterId
        );

      if (details) {
        window.__avttCharacterDetailsCache[
          characterId
        ] = details;
      }
    } catch (error) {
      console.warn(
        "Could not refresh character details for",
        characterId,
        error
      );
    }
  }
}

function startCharacterDetailsRefresh() {
  const existingInterval =
    window[
      AVTT_CHARACTER_DETAILS_INTERVAL_KEY
    ];

  if (existingInterval) {
    window.clearInterval(
      existingInterval
    );
  }

  refreshAllCharacterDetails();

  window[
    AVTT_CHARACTER_DETAILS_INTERVAL_KEY
  ] = window.setInterval(
    refreshAllCharacterDetails,
    AVTT_CHARACTER_DETAILS_REFRESH_MS
  );

  console.log(
    "AVTT character-details refresh started."
  );
}

startCharacterDetailsRefresh();



const AVTT_ROLL_POPUP_STYLE_ID =
  "avtt-roll-popup-style";

const AVTT_ROLL_POPUP_CONTAINER_ID =
  "avtt-roll-popup-container";

const AVTT_ROLL_POPUP_DURATION_MS = 6000;
const AVTT_ROLL_POPUP_MAX_CARDS = 4;

const avttRecentRollPopupSignatures =
  new Map();

const avttRollPopupEntrySignatures =
  new WeakMap();

const avttRollPopupEntryTimers =
  new WeakMap();

function avttIsVisibleElement(element) {
  if (!element) return false;

  const style =
    window.getComputedStyle(element);

  if (
    style.display === "none" ||
    style.visibility === "hidden" ||
    Number(style.opacity || 1) === 0
  ) {
    return false;
  }

  const rect =
    element.getBoundingClientRect();

  return (
    rect.width > 0 &&
    rect.height > 0 &&
    rect.bottom > 0 &&
    rect.right > 0 &&
    rect.top < window.innerHeight &&
    rect.left < window.innerWidth
  );
}

function avttIsGameLogOpen() {
  const tab =
    document.querySelector("#switch_gamelog");

  if (
    !tab?.classList.contains("selected-tab")
  ) {
    return false;
  }

  const gameLogPanel =
    document.querySelector(
      "[class*='GameLogContainer']"
    );

  return avttIsVisibleElement(
    gameLogPanel
  );
}

function avttEnsureRollPopupStyles() {
  if (
    document.getElementById(
      AVTT_ROLL_POPUP_STYLE_ID
    )
  ) {
    return;
  }

  const style =
    document.createElement("style");

  style.id =
    AVTT_ROLL_POPUP_STYLE_ID;

  style.textContent = `
    #${AVTT_ROLL_POPUP_CONTAINER_ID} {
      position: fixed;
      z-index: 999999;
      display: flex;
      flex-direction: column-reverse;
      align-items: flex-end;
      gap: 10px;
      width: min(320px, calc(100vw - 32px));
      pointer-events: none;
      transition:
        right 160ms ease,
        bottom 160ms ease;
    }

    .avtt-roll-popup-card {
      box-sizing: border-box;
      width: 100%;
      max-width: 320px;
      padding: 12px 14px;
      overflow: hidden;
      color: #ffffff;
      background:
        linear-gradient(
          135deg,
          rgba(28, 31, 38, 0.97),
          rgba(12, 14, 18, 0.97)
        );
      border:
        1px solid rgba(255, 255, 255, 0.18);
      border-left:
        5px solid #7799cc;
      border-radius: 9px;
      box-shadow:
        0 8px 26px rgba(0, 0, 0, 0.55);
      font-family:
        -apple-system,
        BlinkMacSystemFont,
        "Segoe UI",
        sans-serif;
      cursor: pointer;
      pointer-events: auto;
      animation:
        avtt-roll-popup-enter 180ms ease-out;
    }

    .avtt-roll-popup-card[data-kind="damage"] {
      border-left-color: #e28a3b;
    }

    .avtt-roll-popup-card[data-kind="heal"] {
      border-left-color: #55b877;
    }

    .avtt-roll-popup-card[data-kind="critical"] {
      border-left-color: #e45151;
    }

    .avtt-roll-popup-card[data-kind="save"],
    .avtt-roll-popup-card[data-kind="check"] {
      border-left-color: #5d9ee8;
    }

    .avtt-roll-popup-card.avtt-roll-popup-leaving {
      opacity: 0;
      transform: translateX(24px);
      transition:
        opacity 180ms ease,
        transform 180ms ease;
    }

    .avtt-roll-popup-name {
      overflow: hidden;
      color: #d7dce5;
      font-size: 13px;
      font-weight: 600;
      line-height: 1.2;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .avtt-roll-popup-label {
      margin-top: 4px;
      overflow: hidden;
      color: #ffffff;
      font-size: 16px;
      font-weight: 700;
      line-height: 1.25;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .avtt-roll-popup-row {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 12px;
      margin-top: 6px;
    }

    .avtt-roll-popup-type {
      color: #aeb7c5;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.06em;
      line-height: 1.2;
      text-transform: uppercase;
    }

    .avtt-roll-popup-total {
      color: #ffffff;
      font-size: 32px;
      font-weight: 800;
      line-height: 0.95;
    }

    @keyframes avtt-roll-popup-enter {
      from {
        opacity: 0;
        transform: translateX(28px);
      }

      to {
        opacity: 1;
        transform: translateX(0);
      }
    }
  `;

  document.head.appendChild(style);
}

function avttGetRollPopupContainer() {
  avttEnsureRollPopupStyles();

  let container =
    document.getElementById(
      AVTT_ROLL_POPUP_CONTAINER_ID
    );

  if (container) {
    return container;
  }

  container =
    document.createElement("div");

  container.id =
    AVTT_ROLL_POPUP_CONTAINER_ID;

  document.body.appendChild(container);

  avttPositionRollPopupContainer();

  return container;
}

function avttPositionRollPopupContainer() {
  const container =
    document.getElementById(
      AVTT_ROLL_POPUP_CONTAINER_ID
    );

  if (!container) return;

  let rightOffset = 22;
  let bottomOffset = 22;

  const visibleSidePanels = [
    ...document.querySelectorAll(
      [
        ".sidepanel-content",
        "[class*='sidepanel-content']"
      ].join(",")
    )
  ].filter(avttIsVisibleElement);

  visibleSidePanels.forEach(panel => {
    const rect =
      panel.getBoundingClientRect();

    const touchesRightEdge =
      rect.right >= window.innerWidth - 10;

    if (
      touchesRightEdge &&
      rect.width > 160
    ) {
      rightOffset = Math.max(
        rightOffset,
        window.innerWidth -
          rect.left +
          16
      );
    }
  });

  const popupLeft =
    window.innerWidth -
    rightOffset -
    320;

  const popupRight =
    window.innerWidth -
    rightOffset;

  const diceElements = [
    ...document.querySelectorAll(
      [
        ".dice-rolling-panel",
        ".dice-roller",
        "[class*='dice-rolling-panel']"
      ].join(",")
    )
  ].filter(avttIsVisibleElement);

  diceElements.forEach(element => {
    const rect =
      element.getBoundingClientRect();

    const horizontallyOverlaps =
      rect.right > popupLeft &&
      rect.left < popupRight;

    const isNearBottom =
      rect.bottom >
      window.innerHeight * 0.55;

    if (
      horizontallyOverlaps &&
      isNearBottom
    ) {
      bottomOffset = Math.max(
        bottomOffset,
        window.innerHeight -
          rect.top +
          18
      );
    }
  });

  container.style.right =
    `${Math.round(rightOffset)}px`;

  container.style.bottom =
    `${Math.round(bottomOffset)}px`;
}

function avttNormalizeRollPopupLines(entry) {
  return String(entry?.innerText || "")
    .split("\n")
    .map(line => line.trim())
    .filter(Boolean);
}

function avttParseRollPopupEntry(entry) {
  const lines =
    avttNormalizeRollPopupLines(entry);

  if (lines.length < 3) {
    return null;
  }

  const totalIndex =
    lines.findIndex(line =>
      /^-?\d+$/.test(line)
    );

  if (totalIndex < 0) {
    return null;
  }

  const total =
    lines[totalIndex];

  const beforeTotal =
    lines.slice(0, totalIndex);

  const rollWords = new Set([
    "ROLL",
    "CHECK",
    "SAVE",
    "TO HIT",
    "DAMAGE",
    "HEAL",
    "INITIATIVE",
    "RECHARGE"
  ]);

  const typeIndex =
    beforeTotal.findIndex(line =>
      rollWords.has(
        line.toUpperCase()
      )
    );

  if (typeIndex < 0) {
    return null;
  }

  const name =
    beforeTotal[0] ||
    "Roll";

  const type =
    beforeTotal[typeIndex] ||
    "ROLL";

  const ignoredLabels =
    new Set([
      "TO: SELF",
      "TO: EVERYONE",
      "CUSTOM"
    ]);

  const possibleLabels =
    beforeTotal
      .slice(1, typeIndex)
      .filter(line =>
        !ignoredLabels.has(
          line.toUpperCase()
        )
      );

  const label =
    possibleLabels.join(" ") ||
    type;

  const upperText =
    lines.join(" ").toUpperCase();

  let kind =
    type.toLowerCase()
      .replace(/\s+/g, "-");

  if (
    upperText.includes("CRITICAL")
  ) {
    kind = "critical";
  } else if (
    upperText.includes("DAMAGE")
  ) {
    kind = "damage";
  } else if (
    upperText.includes("HEAL")
  ) {
    kind = "heal";
  } else if (
    upperText.includes("SAVE")
  ) {
    kind = "save";
  } else if (
    upperText.includes("CHECK")
  ) {
    kind = "check";
  }

  return {
    name,
    label,
    type,
    total,
    kind,
    signature:
      `${name}|${label}|${type}|${total}`
  };
}

function avttRemoveRollPopupCard(card) {
  if (!card?.isConnected) return;

  card.classList.add(
    "avtt-roll-popup-leaving"
  );

  window.setTimeout(() => {
    card.remove();
  }, 190);
}

function avttShowRollPopup(data) {
  if (
    !data ||
    avttIsGameLogOpen()
  ) {
    return;
  }

  const now =
    Date.now();

  for (
    const [signature, timestamp]
    of avttRecentRollPopupSignatures
  ) {
    if (now - timestamp > 2500) {
      avttRecentRollPopupSignatures.delete(
        signature
      );
    }
  }

  const recentTimestamp =
    avttRecentRollPopupSignatures.get(
      data.signature
    );

  if (
    recentTimestamp &&
    now - recentTimestamp < 1200
  ) {
    return;
  }

  avttRecentRollPopupSignatures.set(
    data.signature,
    now
  );

  const container =
    avttGetRollPopupContainer();

  avttPositionRollPopupContainer();

  const card =
    document.createElement("div");

  card.className =
    "avtt-roll-popup-card";

  card.dataset.kind =
    data.kind;

  const name =
    document.createElement("div");

  name.className =
    "avtt-roll-popup-name";

  name.textContent =
    data.name;

  const label =
    document.createElement("div");

  label.className =
    "avtt-roll-popup-label";

  label.textContent =
    data.label;

  const row =
    document.createElement("div");

  row.className =
    "avtt-roll-popup-row";

  const type =
    document.createElement("div");

  type.className =
    "avtt-roll-popup-type";

  type.textContent =
    data.type;

  const total =
    document.createElement("div");

  total.className =
    "avtt-roll-popup-total";

  total.textContent =
    data.total;

  row.append(type, total);
  card.append(name, label, row);

  card.addEventListener(
    "click",
    () => {
      window.$?.(
        "#switch_gamelog"
      )?.trigger("click");

      avttRemoveRollPopupCard(card);
    }
  );

  container.appendChild(card);

  while (
    container.children.length >
    AVTT_ROLL_POPUP_MAX_CARDS
  ) {
    container.firstElementChild?.remove();
  }

  window.setTimeout(() => {
    avttRemoveRollPopupCard(card);
  }, AVTT_ROLL_POPUP_DURATION_MS);
}

function avttHandlePossibleRollEntry(
  entry,
  initializeOnly = false
) {
  if (
    !(entry instanceof HTMLElement)
  ) {
    return;
  }

  const existingTimer =
    avttRollPopupEntryTimers.get(entry);

  if (existingTimer) {
    window.clearTimeout(existingTimer);
  }

  const timer = window.setTimeout(() => {
    avttRollPopupEntryTimers.delete(entry);

    const data =
      avttParseRollPopupEntry(entry);

    if (!data) {
      return;
    }

    const previousSignature =
      avttRollPopupEntrySignatures.get(entry);

    avttRollPopupEntrySignatures.set(
      entry,
      data.signature
    );

    if (initializeOnly) {
      return;
    }

    if (
      previousSignature === data.signature
    ) {
      return;
    }

    avttShowRollPopup(data);
  }, 500);

  avttRollPopupEntryTimers.set(
    entry,
    timer
  );
}

function avttGetGameLogEntryFromNode(node) {
  if (node instanceof Text) {
    return node.parentElement?.closest?.(
      "ol[class*='GameLogEntries'] > li"
    ) || null;
  }

  if (!(node instanceof HTMLElement)) {
    return null;
  }

  if (
    node.matches(
      "ol[class*='GameLogEntries'] > li"
    )
  ) {
    return node;
  }

  return node.closest?.(
    "ol[class*='GameLogEntries'] > li"
  ) || null;
}

function avttScanExistingRollEntries() {
  document
    .querySelectorAll(
      "ol[class*='GameLogEntries'] > li"
    )
    .forEach(entry => {
      avttHandlePossibleRollEntry(
        entry,
        true
      );
    });
}

const AVTT_INFO_POPUP_STYLE_ID = "avtt-info-popup-style";
const AVTT_INFO_POPUP_OVERLAY_ID = "avtt-info-popup-overlay";

function avttEnsureInfoPopupStyles() {
  if (document.getElementById(AVTT_INFO_POPUP_STYLE_ID)) return;

  const style = document.createElement("style");
  style.id = AVTT_INFO_POPUP_STYLE_ID;

  style.textContent = `
    #${AVTT_INFO_POPUP_OVERLAY_ID} {
      position: fixed;
      inset: 0;
      z-index: 999998;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(0, 0, 0, 0.72);
      animation: avtt-info-popup-fade-in 120ms ease-out;
    }

    .avtt-info-popup-card {
      box-sizing: border-box;
      max-width: min(96vw, 1800px);
      max-height: 96vh;
      display: flex;
      flex-direction: column;
      background:
        linear-gradient(
          135deg,
          rgba(28, 31, 38, 0.97),
          rgba(12, 14, 18, 0.97)
        );
      border: 1px solid rgba(255, 255, 255, 0.18);
      border-radius: 10px;
      box-shadow: 0 12px 40px rgba(0, 0, 0, 0.6);
      color: #ffffff;
      font-family:
        -apple-system,
        BlinkMacSystemFont,
        "Segoe UI",
        sans-serif;
      overflow: hidden;
    }

    .avtt-info-popup-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 14px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.12);
    }

    .avtt-info-popup-title {
      font-size: 15px;
      font-weight: 600;
    }

    .avtt-info-popup-close {
      cursor: pointer;
      background: none;
      border: none;
      color: #ffffff;
      font-size: 20px;
      line-height: 1;
      padding: 2px 6px;
      opacity: 0.75;
    }

    .avtt-info-popup-close:hover {
      opacity: 1;
    }

    .avtt-info-popup-header-actions {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .avtt-info-popup-send-log {
      cursor: pointer;
      background: rgba(255, 255, 255, 0.1);
      border: 1px solid rgba(255, 255, 255, 0.25);
      color: #ffffff;
      font-size: 12px;
      line-height: 1;
      padding: 6px 10px;
      border-radius: 5px;
      font-family: inherit;
      white-space: nowrap;
    }

    .avtt-info-popup-send-log:hover {
      background: rgba(255, 255, 255, 0.2);
    }

    .avtt-info-popup-body {
      overflow: auto;
      padding: 14px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .avtt-info-popup-body img {
      max-width: 100%;
      max-height: 88vh;
      display: block;
      border-radius: 4px;
    }

    .avtt-info-popup-error {
      padding: 20px;
      opacity: 0.8;
      font-size: 14px;
    }

    @keyframes avtt-info-popup-fade-in {
      from { opacity: 0; }
      to { opacity: 1; }
    }
  `;

  document.head.appendChild(style);
}

const AVTT_INFO_POPUP_ZOOM_SCALE = 2.5;

function avttAttachImageZoom(img) {
  img.style.transition = "transform 180ms ease-out";
  img.style.cursor = "zoom-in";
  img.style.willChange = "transform";

  let zoomed = false;

  img.addEventListener("click", (event) => {
    event.stopPropagation();

    if (zoomed) {
      img.style.transform = "scale(1)";
      img.style.cursor = "zoom-in";
      zoomed = false;
      return;
    }

    const rect = img.getBoundingClientRect();
    const originX = ((event.clientX - rect.left) / rect.width) * 100;
    const originY = ((event.clientY - rect.top) / rect.height) * 100;

    img.style.transformOrigin = `${originX}% ${originY}%`;
    img.style.transform = `scale(${AVTT_INFO_POPUP_ZOOM_SCALE})`;
    img.style.cursor = "zoom-out";
    zoomed = true;
  });
}

function avttSendInfoPopupImageToGameLog(cmd) {
  if (!cmd.imageDataUrl) {
    console.error("avttSendInfoPopupImageToGameLog: no imageDataUrl on command", cmd);
    return false;
  }

  if (
    !window.MB ||
    typeof window.MB.inject_chat !== "function" ||
    typeof window.MB.encode_message_text !== "function"
  ) {
    console.error("avttSendInfoPopupImageToGameLog: window.MB.inject_chat is not available on this page");
    return false;
  }

  try {
    const escapeHtml = (value) => String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");

    const safeTitle = escapeHtml(cmd.title || "");

    const titleHtml = safeTitle
      ? `<div style="display:block;width:100%;text-align:left !important;font-weight:bold;font-size:16px;margin:0 0 6px 0;padding:0 0 4px 0;border-bottom:1px solid #999;">${safeTitle}</div>`
      : "";

    const html = `
      <div style="display:block;width:100%;text-align:left !important;">
        ${titleHtml}
        <img src="${cmd.imageDataUrl}" style="max-width:100%;border-radius:4px;display:block;" />
      </div>
    `;

    console.log("avttSendInfoPopupImageToGameLog: sending", { title: cmd.title, htmlLength: html.length });

    window.MB.inject_chat({
      player: window.PLAYER_NAME,
      img: window.PLAYER_IMG,
      text: window.MB.encode_message_text(html)
    });

    if (typeof notify_gamelog === "function") {
      notify_gamelog([]);
    }

    return true;
  } catch (err) {
    console.error("Failed to send info popup image to game log:", err);
    return false;
  }
}

let avttInfoPopupOpenImage = null;

function avttCloseInfoPopup() {
  document
    .getElementById(AVTT_INFO_POPUP_OVERLAY_ID)
    ?.remove();

  avttInfoPopupOpenImage = null;
}

function avttHandleShowImagePopupCommand(cmd) {
  const isOpen = !!document.getElementById(
    AVTT_INFO_POPUP_OVERLAY_ID
  );

  if (isOpen && avttInfoPopupOpenImage === cmd.image) {
    avttCloseInfoPopup();
    return;
  }

  avttShowInfoPopup(cmd);
}

function avttShowInfoPopup(cmd) {
  avttEnsureInfoPopupStyles();
  avttCloseInfoPopup();

  avttInfoPopupOpenImage = cmd.image;

  const overlay = document.createElement("div");
  overlay.id = AVTT_INFO_POPUP_OVERLAY_ID;

  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) avttCloseInfoPopup();
  });

  const card = document.createElement("div");
  card.className = "avtt-info-popup-card";

  const header = document.createElement("div");
  header.className = "avtt-info-popup-header";

  const title = document.createElement("div");
  title.className = "avtt-info-popup-title";
  title.textContent = cmd.title || "Player Information";

  const closeButton = document.createElement("button");
  closeButton.className = "avtt-info-popup-close";
  closeButton.textContent = "×";
  closeButton.addEventListener("click", avttCloseInfoPopup);

  const headerActions = document.createElement("div");
  headerActions.className = "avtt-info-popup-header-actions";

  if (cmd.imageDataUrl) {
    const sendLogButton = document.createElement("button");
    sendLogButton.className = "avtt-info-popup-send-log";
    sendLogButton.textContent = "Send to Game Log";

    sendLogButton.addEventListener("click", () => {
      const succeeded = avttSendInfoPopupImageToGameLog(cmd);

      sendLogButton.textContent = succeeded
        ? "Sent!"
        : "Failed - see console";

      setTimeout(() => {
        sendLogButton.textContent = "Send to Game Log";
      }, 1500);
    });

    headerActions.appendChild(sendLogButton);
  }

  headerActions.appendChild(closeButton);
  header.append(title, headerActions);

  const body = document.createElement("div");
  body.className = "avtt-info-popup-body";

  if (cmd.imageDataUrl) {
    const img = document.createElement("img");
    img.src = cmd.imageDataUrl;
    img.alt = cmd.title || "Player information image";

    if (cmd.zoomEnabled) {
      avttAttachImageZoom(img);
    }

    body.appendChild(img);
  } else {
    const error = document.createElement("div");
    error.className = "avtt-info-popup-error";

    error.textContent = cmd.imageError
      ? `Could not load image: ${cmd.imageError}`
      : "No image available.";

    body.appendChild(error);
  }

  card.append(header, body);
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  document.addEventListener("keydown", function avttInfoPopupEscHandler(event) {
    if (event.key === "Escape") {
      avttCloseInfoPopup();
      document.removeEventListener("keydown", avttInfoPopupEscHandler);
    }
  });
}

function avttInitializeRollPopups() {
  avttEnsureRollPopupStyles();
  avttGetRollPopupContainer();
  avttScanExistingRollEntries();

  const observer =
    new MutationObserver(mutations => {
      const changedEntries =
        new Set();

      mutations.forEach(mutation => {
        const targetEntry =
          avttGetGameLogEntryFromNode(
            mutation.target
          );

        if (targetEntry) {
          changedEntries.add(targetEntry);
        }

        mutation.addedNodes.forEach(node => {
          const addedEntry =
            avttGetGameLogEntryFromNode(node);

          if (addedEntry) {
            changedEntries.add(addedEntry);
          }

          if (
            node instanceof HTMLElement
          ) {
            node
              .querySelectorAll?.(
                "ol[class*='GameLogEntries'] > li"
              )
              .forEach(entry => {
                changedEntries.add(entry);
              });
          }
        });
      });

      changedEntries.forEach(entry => {
        avttHandlePossibleRollEntry(
          entry,
          false
        );
      });
    });

  observer.observe(
    document.documentElement,
    {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true
    }
  );

  window.addEventListener(
    "resize",
    avttPositionRollPopupContainer
  );

  window.setInterval(
    avttPositionRollPopupContainer,
    1000
  );

  console.log(
    "AVTT roll popup observer initialized"
  );
}

window.setTimeout(
  avttInitializeRollPopups,
  2500
);

const AVTT_BUILT_IN_CONDITIONS = new Set([
  "Blinded",
  "Charmed",
  "Deafened",
  "Exhaustion",
  "Frightened",
  "Grappled",
  "Incapacitated",
  "Invisible",
  "Paralyzed",
  "Petrified",
  "Poisoned",
  "Prone",
  "Restrained",
  "Stunned",
  "Unconscious",
  "Concentration(Reminder)",
  "Reaction Used",
  "Flying",
  "Burning",
  "Rage",
  "Blessed",
  "Baned",
  "Bloodied",
  "Advantage",
  "Disadvantage",
  "Bardic Inspiration",
  "Hasted"
]);

// Turns a condition on or off on one token (the Stream Deck's condition
// buttons, through "toggleCondition"; also the timer's Auto Remove below).
// `cmd.duration` (rounds) starts AboveVTT's own condition timer on a
// condition it adds: the badge on the condition counts down at the end of
// the creature's turns in the combat tracker, or at the start of them with
// `cmd.countAt` "start".
function avttToggleConditionOnToken(token, cmd, mode, condition) {

  if (mode === "customMarker") {
    const color = String(cmd.markerColor || "#ff0000");
    const text = String(cmd.markerText || condition || "").trim();

    const customConditions = token.options.custom_conditions || [];
    const existing = customConditions.find(c =>
      String(c.name || "").toLowerCase() === color.toLowerCase()
    );

    if (!existing) {
      token.addCondition(color, text);
      avttSetConditionTimer(token, color, cmd);
    } else if (String(existing.text || "") === text) {
      token.removeCondition(color);
    } else {
      token.removeCondition(color);
      token.addCondition(color, text);
      avttSetConditionTimer(token, color, cmd);
    }

    token.place_sync_persist();

    console.log("toggleCustomMarker:", {
      color,
      text
    });

    return;
  }

  const nativeConditions = token.options.conditions || [];
  const customConditions = token.options.custom_conditions || [];

  const hasNativeCondition = nativeConditions.some(c => {
    const name = typeof c === "string" ? c : c.name;
    return String(name || "").toLowerCase() === condition.toLowerCase();
  });

  const hasCustomCondition = customConditions.some(c => {
    const name = typeof c === "string" ? c : c.name || c.text;
    return String(name || "").toLowerCase() === condition.toLowerCase();
  });

  const isPc =
    token.options?.itemType === "pc" &&
    token.options?.characterId;

  if (isPc) {
    const characterId =
      String(token.options.characterId);

    const ddbConditions = new Set([
      "blinded",
      "charmed",
      "deafened",
      "exhaustion",
      "frightened",
      "grappled",
      "incapacitated",
      "invisible",
      "paralyzed",
      "petrified",
      "poisoned",
      "prone",
      "restrained",
      "stunned",
      "unconscious"
    ]);

    const conditionKey =
      condition.trim().toLowerCase();

    const currentConditions = (
      token.options.conditions || []
    ).map(entry => {
      if (typeof entry === "string") {
        return {
          name: entry,
          level: null
        };
      }

      return {
        ...entry,
        name: String(entry?.name || ""),
        level: entry?.level ?? null
      };
    }).filter(entry => entry.name);

    const nextConditions =
      hasNativeCondition
        ? currentConditions.filter(entry =>
            String(entry.name || "")
              .toLowerCase() !==
            conditionKey
          )
        : [
            ...currentConditions,
            {
              name: condition,
              level: null,
              ...avttConditionTimerFields(cmd)
            }
          ];

    if (ddbConditions.has(conditionKey)) {
      token.options.conditions =
        nextConditions.map(entry => ({
          ...entry
        }));

      const pcConditions =
        nextConditions.filter(entry =>
          ddbConditions.has(
            String(entry.name || "")
              .toLowerCase()
          )
        );

      const pc =
        (window.pcs || []).find(entry =>
          String(entry.characterId) ===
            characterId ||
          entry.name === token.options?.name
        );

      if (pc) {
        pc.conditions =
          pcConditions.map(entry => ({
            ...entry
          }));
      }

      window.update_pc_with_data?.(
        characterId,
        {
          conditions:
            pcConditions.map(entry => ({
              ...entry
            }))
        }
      );

      console.log(
        "toggleCondition: updated PC sheet condition",
        {
          characterId,
          token: token.options?.name,
          condition,
          active: !hasNativeCondition,
          conditions: pcConditions
        }
      );
    } else {
      // Non-D&D effects belong only in custom_conditions.
      // Remove any native duplicate left by older behavior.
      token.options.conditions =
                       currentConditions
          .filter(entry =>
            String(entry.name || "")
              .toLowerCase() !==
            conditionKey
          )
          .map(entry => ({
            ...entry
          }));

      const currentCustomConditions = [
        ...(token.options.custom_conditions || [])
      ];

      const nextCustomConditions =
        hasCustomCondition
          ? currentCustomConditions.filter(entry => {
              const name =
                typeof entry === "string"
                  ? entry
                  : entry?.name || entry?.text;

              return String(name || "")
                .toLowerCase() !==
                conditionKey;
            })
          : [
              ...currentCustomConditions,
              {
                name: condition,
                text: "",
                ...avttConditionTimerFields(cmd)
              }
            ];

      token.options.custom_conditions =
        nextCustomConditions.map(entry =>
          typeof entry === "string"
            ? {
                name: entry,
                text: ""
              }
            : {
                ...entry
              }
        );

      console.log(
        "toggleCondition: updated AVTT token condition",
        {
          characterId,
          token: token.options?.name,
          condition,
          active: !hasCustomCondition,
          customConditions:
            token.options.custom_conditions
        }
      );
    }

    token.place_sync_persist();
    return;
  }

  if (hasNativeCondition || hasCustomCondition) {
    token.removeCondition(condition);
  } else {
    token.addCondition(condition);
    avttSetConditionTimer(token, condition, cmd);
  }

  token.place_sync_persist();
}

// AboveVTT's condition timer fields for a button's settings: { duration }
// in rounds, plus our flags: avttAutoRemove when Auto Remove is on, and
// avttCountAtStart when "Count down at" is Start of turn. Empty with no
// duration.
function avttConditionTimerFields(cmd) {
  const duration = parseInt(cmd?.duration, 10);
  if (!(duration > 0)) return {};
  const fields = { duration };
  if (cmd.removeOnTurnStart) fields.avttAutoRemove = true;
  if (cmd.countAt === "start") fields.avttCountAtStart = true;
  return fields;
}

// Puts the timer on a condition just added to `token` (and its copy in
// all_token_objects), found by name.
function avttSetConditionTimer(token, name, cmd) {
  const fields = avttConditionTimerFields(cmd);
  if (!fields.duration) return;
  const key = String(name || "").toLowerCase();
  const copies = [token, window.all_token_objects?.[token.options?.id]].filter(Boolean);
  copies.forEach(t => {
    [t.options?.conditions, t.options?.custom_conditions].forEach(list => {
      (list || []).forEach(entry => {
        if (entry && typeof entry === "object" && String(entry.name || "").toLowerCase() === key) Object.assign(entry, fields);
      });
    });
  });
}

// Auto Remove: AboveVTT counts a timer down (adjust_condition_duration,
// -1) when the creature's turn ends, and only marks it "expired" at 0; a
// condition the Stream Deck added with Auto Remove is taken off instead.
// Wraps AboveVTT's function once (installed from the combat-state sender,
// which already runs every second, so no new timer).
function avttRemoveExpiredConditions(token) {
  const expired = [
    ...(token.options?.conditions || []),
    ...(token.options?.custom_conditions || [])
  ].filter(entry => entry && typeof entry === "object" && entry.avttAutoRemove && parseInt(entry.duration, 10) <= 0);
  expired.forEach(entry => {
    const name = String(entry.name || "");
    if (/^#[0-9a-f]{3,8}$/i.test(name)) {
      avttToggleConditionOnToken(token, { mode: "customMarker", markerColor: name, markerText: String(entry.text || "") }, "customMarker", name);
    } else {
      avttToggleConditionOnToken(token, { mode: "condition", condition: name }, "condition", name);
    }
    console.log("Auto Remove: timer ran out", { token: token.options?.name, condition: name });
  });
}

// Info boxes for AboveVTT's own statuses: hovering a condition on a token
// shows its rules when AboveVTT's CONDITIONS list has text for its name
// (filled from D&D Beyond for the 15 conditions, plus Bloodied and
// Burning). These statuses have none, so they're added here (2024 rules),
// once, and only where AboveVTT has no text of its own.
const AVTT_STATUS_DESCRIPTIONS = {
  "Concentration(Reminder)":
    "<p>Some spells and effects last only while their creator keeps <b>Concentration</b>. It ends if the creator casts or starts another Concentration effect, has the Incapacitated condition, or dies.</p>" +
    "<p><b>Taking damage:</b> make a Constitution saving throw to keep it. DC 10 or half the damage taken, whichever is higher (max DC 30).</p>",
  "Reaction Used":
    "<p>This creature has taken its <b>Reaction</b> (for example an Opportunity Attack or a spell like Shield) and can't take another until the start of its next turn.</p>",
  "Flying":
    "<p>This creature is <b>flying</b>. It falls if it has the Incapacitated or Prone condition or its Fly Speed drops to 0, unless it can hover.</p>",
  "Rage":
    "<p>While raging (Barbarian, no Heavy armor):</p><ul>" +
    "<li>Resistance to Bludgeoning, Piercing and Slashing damage.</li>" +
    "<li>Bonus to damage with Strength attacks (Rage Damage).</li>" +
    "<li>Advantage on Strength checks and Strength saving throws.</li>" +
    "<li>Can't cast spells or keep Concentration.</li></ul>" +
    "<p>Lasts until the end of the Barbarian's next turn, extended by attacking, forcing a saving throw or using a Bonus Action; up to 10 minutes. Ends early in Heavy armor or with the Incapacitated condition.</p>",
  "Blessed":
    "<p><b>Bless:</b> whenever this creature makes an attack roll or a saving throw, it adds <b>1d4</b> to the roll. (Concentration, up to 1 minute.)</p>",
  "Baned":
    "<p><b>Bane:</b> whenever this creature makes an attack roll or a saving throw, it subtracts <b>1d4</b> from the roll. (Concentration, up to 1 minute.)</p>",
  "Advantage":
    "<p>This creature has <b>Advantage</b>: on the D20 Test it applies to, roll two d20s and use the higher. Advantage and Disadvantage on the same roll cancel out.</p>",
  "Disadvantage":
    "<p>This creature has <b>Disadvantage</b>: on the D20 Test it applies to, roll two d20s and use the lower. Advantage and Disadvantage on the same roll cancel out.</p>",
  "Bardic Inspiration":
    "<p>This creature has a <b>Bardic Inspiration</b> die (d6, larger at higher Bard levels). Once within the hour, when it fails a D20 Test, it can roll the die and add the number to the d20, possibly turning the failure into a success. The die is used up when rolled.</p>",
  "Hasted":
    "<p><b>Haste:</b></p><ul>" +
    "<li>Speed doubled; +2 to Armor Class; Advantage on Dexterity saving throws.</li>" +
    "<li>An extra action each turn: Attack (one attack only), Dash, Disengage, Hide or Utilize.</li></ul>" +
    "<p>When the spell ends, it has the Incapacitated condition and a Speed of 0 until the end of its next turn. (Concentration, up to 1 minute.)</p>"
};

// Your own info text (a condition button's Info Text), saved in this
// browser by condition name ("Hexed", or a marker's color "#ff0000"), so
// it's back after a reload. It replaces any other text for that name.
const AVTT_CONDITION_INFO_KEY = "avtt-condition-info";

function avttLoadConditionInfo() {
  try {
    const saved = JSON.parse(localStorage.getItem(AVTT_CONDITION_INFO_KEY) || "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

// An info box's HTML from a saved entry: the text (blank lines start
// paragraphs) or { text, title, tag }. With no text (a tag only), the
// condition's own text is kept. The title and tag ride along as hidden
// data-avtt-title / data-avtt-tag marks that avttInstallTooltipTitles
// puts in the box's header (AboveVTT writes the condition's name, a
// marker's color "#ffff00", and "Condition" there).
function avttInfoTextToHtml(saved, ownHtml = "") {
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const entry = saved && typeof saved === "object" ? saved : { text: saved };
  const title = String(entry.title || "").trim();
  const tag = String(entry.tag || "").trim();
  const marks =
    (title ? `<span data-avtt-title="${esc(title)}" hidden></span>` : "") +
    (tag ? `<span data-avtt-tag="${esc(tag)}" hidden></span>` : "");
  const text = String(entry.text || "").trim();
  return marks + (text ? avttMarkdownToHtml(text) : ownHtml);
}

// A small, safe Markdown for Info Text: the text is escaped first, then
// **bold**, *italic* or _italic_, ~~strikethrough~~, `code`,
// [links](https://...), "# " / "## " headings, "- " or "* " bullet lists,
// "1. " numbered lists and "> " quotes. Blank lines start paragraphs; a
// single line break stays a line break.
function avttMarkdownToHtml(text) {
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const inline = t => esc(t)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/__(.+?)__/g, "<b>$1</b>")
    .replace(/~~(.+?)~~/g, "<s>$1</s>")
    .replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\w)/g, "$1<i>$2</i>")
    .replace(/(^|[^_\w])_(?!\s)(.+?)_(?!\w)/g, "$1<i>$2</i>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  return String(text)
    .trim()
    .split(/\n\s*\n/)
    .map(block => {
      const lines = block.split("\n").map(l => l.trim()).filter(Boolean);
      if (lines.every(l => /^[-*•]\s+/.test(l))) {
        return `<ul>${lines.map(l => `<li>${inline(l.replace(/^[-*•]\s+/, ""))}</li>`).join("")}</ul>`;
      }
      if (lines.every(l => /^\d+[.)]\s+/.test(l))) {
        return `<ol>${lines.map(l => `<li>${inline(l.replace(/^\d+[.)]\s+/, ""))}</li>`).join("")}</ol>`;
      }
      if (lines.every(l => /^>\s?/.test(l))) {
        return `<blockquote>${lines.map(l => inline(l.replace(/^>\s?/, ""))).join("<br>")}</blockquote>`;
      }
      return lines
        .map(l => {
          const heading = l.match(/^(#{1,3})\s+(.*)$/);
          return heading ? `<h${heading[1].length + 3}>${inline(heading[2])}</h${heading[1].length + 3}>` : null;
        })
        .reduce((out, h, i) => {
          if (h) return out.concat({ h });
          const last = out[out.length - 1];
          if (last && "p" in last) last.p.push(inline(lines[i]));
          else out.push({ p: [inline(lines[i])] });
          return out;
        }, [])
        .map(part => ("h" in part ? part.h : `<p>${part.p.join("<br>")}</p>`))
        .join("");
    })
    .join("");
}

// A condition's text before any of ours (D&D Beyond's, or the statuses'
// below), kept the first time it's replaced, for a tag-only entry.
function avttOwnConditionHtml(name) {
  window.__avttOwnConditionHtml ??= {};
  if (!(name in window.__avttOwnConditionHtml)) {
    window.__avttOwnConditionHtml[name] = String(window.CONDITIONS?.[name] || "").replace(/<span data-avtt-(title|tag)="[^"]*" hidden><\/span>/g, "");
  }
  return window.__avttOwnConditionHtml[name];
}

// Saves a button's Info Text, title (a marker's) and tag for `name`, and
// shows them from now on. Needs a text or a tag.
function avttSetConditionInfo(name, { text = "", title = "", tag = "" } = {}) {
  const key = String(name || "").trim();
  const value = {};
  if (String(text).trim()) value.text = String(text).trim();
  if (String(title).trim()) value.title = String(title).trim();
  if (String(tag).trim()) value.tag = String(tag).trim();
  if (!key || (!value.text && !value.tag)) return;
  const saved = avttLoadConditionInfo();
  if (JSON.stringify(saved[key]) !== JSON.stringify(value)) {
    saved[key] = value;
    try {
      localStorage.setItem(AVTT_CONDITION_INFO_KEY, JSON.stringify(saved));
    } catch {
      // Not saved: still shown until the page reloads.
    }
  }
  if (window.CONDITIONS && typeof window.CONDITIONS === "object") {
    window.CONDITIONS[key] = avttInfoTextToHtml(value, avttOwnConditionHtml(key));
  }
}

// The header of a condition's info box: a data-avtt-title replaces the
// name (a marker's color) and a data-avtt-tag the "Condition" tag. Wraps
// AboveVTT's setup_tooltip_flyout once.
function avttInstallTooltipTitles() {
  if (window.__avttTooltipTitlesWrapped) return;
  const original = window.setup_tooltip_flyout;
  if (typeof original !== "function") return;
  window.setup_tooltip_flyout = function (flyout, html, ...rest) {
    if (typeof html === "string" && html.includes("data-avtt-")) {
      const title = html.match(/data-avtt-title="([^"]*)"/)?.[1];
      const tag = html.match(/data-avtt-tag="([^"]*)"/)?.[1];
      if (title) html = html.replace(/(<div class="tooltip-header-text">)[\s\S]*?(<\/div>)/, `$1${title}$2`);
      if (tag) html = html.replace(/(<div class="tooltip-header-identifier[^"]*">)[\s\S]*?(<\/div>)/, `$1${tag}$2`);
    }
    return original.call(this, flyout, html, ...rest);
  };
  window.__avttTooltipTitlesWrapped = true;
}

// Tags for the statuses above (instead of "Condition").
const AVTT_STATUS_TAGS = {
  "Concentration(Reminder)": "Status",
  "Reaction Used": "Status",
  "Flying": "Status",
  "Rage": "Class Feature",
  "Blessed": "Spell",
  "Baned": "Spell",
  "Advantage": "Rule",
  "Disadvantage": "Rule",
  "Bardic Inspiration": "Class Feature",
  "Hasted": "Spell"
};

function avttAddStatusDescriptions() {
  avttInstallTooltipTitles();
  if (window.__avttStatusDescriptionsAdded) return;
  // Wait for AboveVTT to fill CONDITIONS from D&D Beyond (it would replace
  // ours for the same names).
  if (!window.CONDITIONS || typeof window.CONDITIONS !== "object" || !window.CONDITIONS.Blinded) return;
  Object.entries(AVTT_STATUS_DESCRIPTIONS).forEach(([name, html]) => {
    if (!window.CONDITIONS[name]) {
      window.CONDITIONS[name] = html;
      window.CONDITIONS[name] = avttInfoTextToHtml({ tag: AVTT_STATUS_TAGS[name] }, avttOwnConditionHtml(name));
    }
  });
  // Your own (a button's Info Text, title and tag) last, so they win.
  Object.entries(avttLoadConditionInfo()).forEach(([name, saved]) => {
    window.CONDITIONS[name] = avttInfoTextToHtml(saved, avttOwnConditionHtml(name));
  });
  window.__avttStatusDescriptionsAdded = true;
}

// Whether a press of this button would remove the condition from `token`
// (it has it; a Custom Marker only with the same text), as
// avttToggleConditionOnToken decides.
function avttTokenHasCondition(token, mode, condition, cmd) {
  const custom = token.options?.custom_conditions || [];
  if (mode === "customMarker") {
    const color = String(cmd.markerColor || "#ff0000").toLowerCase();
    const text = String(cmd.markerText || condition || "").trim();
    const existing = custom.find(c => String(c?.name || "").toLowerCase() === color);
    return !!existing && String(existing.text || "") === text;
  }
  const key = String(condition || "").toLowerCase();
  const named = entry => String((typeof entry === "string" ? entry : entry?.name || entry?.text) || "").toLowerCase() === key;
  return (token.options?.conditions || []).some(named) || custom.some(named);
}

// The condition buttons' "Ask for Duration" prompt: the rounds (filled in
// with the button's Duration, if any), when they count down (starting on
// the button's setting) and Add / Add (Remove with Timer), or Cancel.
// Resolves { duration, autoRemove, countAt } (duration 0 = no timer) or
// null if cancelled. Enter = Add, Escape = Cancel.
// A prompt with one button per choice; a click applies it. The tokens'
// current choice is marked. Keys 1-9 pick a choice, Escape cancels.
// Resolves the choice's value, or null if cancelled.
function avttShowChoicePrompt({ title, choices, current } = {}) {
  avttEnsurePromptStyles();
  document.getElementById("avtt-prompt-overlay")?.remove();

  const overlay = document.createElement("div");
  overlay.id = "avtt-prompt-overlay";
  const modal = document.createElement("div");
  modal.className = "avtt-prompt-modal";
  const heading = document.createElement("div");
  heading.className = "avtt-prompt-title";
  heading.textContent = title || "Choose";
  const list = document.createElement("div");
  list.className = "avtt-choice-list";

  return new Promise(resolve => {
    const finish = value => {
      document.removeEventListener("keydown", onKey, true);
      overlay.remove();
      resolve(value);
    };
    const buttons = (choices || []).map((choice, index) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "avtt-choice-button";
      const isCurrent = current !== undefined && String(choice.value) === String(current);
      if (isCurrent) b.classList.add("avtt-choice-current");
      b.innerHTML = `<span class="avtt-choice-key">${index < 9 ? index + 1 : ""}</span><span class="avtt-choice-label"></span>${isCurrent ? '<span class="avtt-choice-now">current</span>' : ""}`;
      b.querySelector(".avtt-choice-label").textContent = choice.label;
      b.addEventListener("click", () => finish(choice.value));
      list.append(b);
      return b;
    });
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "avtt-prompt-button avtt-prompt-button-cancel avtt-choice-cancel";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => finish(null));

    const onKey = event => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        finish(null);
        return;
      }
      const n = Number(event.key);
      if (n >= 1 && n <= buttons.length && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        event.stopPropagation();
        finish(choices[n - 1].value);
      }
    };
    overlay.addEventListener("click", event => {
      if (event.target === overlay) finish(null);
    });
    document.addEventListener("keydown", onKey, true);

    modal.append(heading, list, cancel);
    overlay.append(modal);
    document.body.append(overlay);
    requestAnimationFrame(() => (list.querySelector(".avtt-choice-current") || buttons[0])?.focus());
  });
}

// What can be cleared from these tokens: each condition (by name) and each
// marker (by color and text), once, with how many of the tokens have it.
function avttClearableItems(tokens) {
  const items = new Map();
  tokens.forEach(token => {
    const seen = new Set();
    const add = (key, item) => {
      if (seen.has(key)) return;
      seen.add(key);
      const existing = items.get(key);
      if (existing) existing.count += 1;
      else items.set(key, { ...item, key, count: 1 });
    };
    (token.options?.conditions || []).forEach(entry => {
      const name = String((typeof entry === "string" ? entry : entry?.name) || "");
      if (name) add(`c:${name.toLowerCase()}`, { kind: "condition", name, duration: entry?.duration });
    });
    (token.options?.custom_conditions || []).forEach(entry => {
      const name = String((typeof entry === "string" ? entry : entry?.name) || "");
      if (!name) return;
      if (/^#[0-9a-f]{3,8}$/i.test(name)) {
        const text = String(entry?.text || "");
        add(`m:${name.toLowerCase()}|${text}`, { kind: "marker", name, text, duration: entry?.duration });
      } else {
        add(`c:${name.toLowerCase()}`, { kind: "condition", name, duration: entry?.duration });
      }
    });
  });
  return [...items.values()];
}

// Clear Markers' prompt: a checkbox for each condition and marker on the
// selected tokens (none ticked), with Select All. Resolves the ticked
// items, or null if cancelled. Enter = Remove, Escape = Cancel.
function avttShowClearMarkersPrompt(items, tokenCount) {
  avttEnsurePromptStyles();
  document.getElementById("avtt-prompt-overlay")?.remove();

  const overlay = document.createElement("div");
  overlay.id = "avtt-prompt-overlay";
  const modal = document.createElement("div");
  modal.className = "avtt-prompt-modal";
  const heading = document.createElement("div");
  heading.className = "avtt-prompt-title";
  heading.textContent = "Remove Conditions & Markers";
  const list = document.createElement("div");
  list.className = "avtt-check-list";

  const all = document.createElement("label");
  all.className = "avtt-check-row avtt-check-all";
  const allBox = document.createElement("input");
  allBox.type = "checkbox";
  all.append(allBox, document.createTextNode("Select All"));

  const boxes = items.map(item => {
    const row = document.createElement("label");
    row.className = "avtt-check-row";
    const box = document.createElement("input");
    box.type = "checkbox";
    const swatch = document.createElement("span");
    swatch.className = "avtt-check-swatch";
    if (item.kind === "marker") swatch.style.background = item.name;
    const label = document.createElement("span");
    label.className = "avtt-check-label";
    label.textContent = item.kind === "marker" ? item.text || "Marker" : item.name;
    const extra = document.createElement("span");
    extra.className = "avtt-check-extra";
    const bits = [];
    if (!isNaN(parseInt(item.duration, 10))) bits.push(`${parseInt(item.duration, 10)} rnd`);
    if (tokenCount > 1) bits.push(`${item.count} of ${tokenCount}`);
    extra.textContent = bits.join(" · ");
    row.append(box, swatch, label, extra);
    list.append(row);
    return box;
  });

  const error = document.createElement("div");
  error.className = "avtt-prompt-error";
  const buttons = document.createElement("div");
  buttons.className = "avtt-prompt-buttons";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "avtt-prompt-button avtt-prompt-button-cancel";
  cancel.textContent = "Cancel";
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "avtt-prompt-button avtt-prompt-button-ok";
  remove.textContent = "Remove";
  buttons.append(cancel, remove);

  const update = () => {
    const ticked = boxes.filter(box => box.checked).length;
    allBox.checked = ticked === boxes.length;
    allBox.indeterminate = ticked > 0 && ticked < boxes.length;
    remove.textContent = ticked ? `Remove (${ticked})` : "Remove";
    error.textContent = "";
  };
  allBox.addEventListener("change", () => {
    boxes.forEach(box => (box.checked = allBox.checked));
    update();
  });
  boxes.forEach(box => box.addEventListener("change", update));

  modal.append(heading, all, list, error, buttons);
  overlay.append(modal);
  document.body.append(overlay);
  requestAnimationFrame(() => (boxes[0] || cancel).focus());

  return new Promise(resolve => {
    const finish = value => {
      document.removeEventListener("keydown", onKey, true);
      overlay.remove();
      resolve(value);
    };
    const submit = () => {
      const chosen = items.filter((item, i) => boxes[i].checked);
      if (!chosen.length) {
        error.textContent = "Tick what to remove.";
        return;
      }
      finish(chosen);
    };
    const onKey = event => {
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        submit();
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        finish(null);
      }
    };
    cancel.addEventListener("click", () => finish(null));
    remove.addEventListener("click", submit);
    overlay.addEventListener("click", event => {
      if (event.target === overlay) finish(null);
    });
    document.addEventListener("keydown", onKey, true);
  });
}

// Clear Markers with "Choose What to Remove": takes the ticked conditions
// and markers off every selected token that has them.
async function avttClearChosenMarkers() {
  const tokens = avttSelectedTokensForPrompt();
  if (!tokens) return;
  const items = avttClearableItems(tokens);
  if (!items.length) {
    void avttShowPrompt({ title: "No conditions or markers on the selected token" + (tokens.length > 1 ? "s" : ""), requiresValue: false, autoCloseMs: 1800 });
    return;
  }
  const chosen = await avttShowClearMarkersPrompt(items, tokens.length);
  if (!chosen) return;
  tokens.forEach(token => {
    chosen.forEach(item => {
      if (item.kind === "marker") {
        const has = (token.options?.custom_conditions || []).some(entry => String(entry?.name || "").toLowerCase() === item.name.toLowerCase() && String(entry?.text || "") === item.text);
        if (has) avttToggleConditionOnToken(token, { mode: "customMarker", markerColor: item.name, markerText: item.text }, "customMarker", item.name);
      } else if (avttTokenHasCondition(token, "condition", item.name, {})) {
        avttToggleConditionOnToken(token, { mode: "condition", condition: item.name }, "condition", item.name);
      }
    });
  });
  console.log("clearMarkers: removed", chosen.map(item => item.text || item.name));
}

// The condition buttons' "Ask on Screen" mode: the official conditions
// and AboveVTT's statuses as checkboxes in two groups, ticked for what the
// selected tokens have (a dash and "2 of 3" when only some have it), with
// the timer for the ones added. Resolves { changes, duration, autoRemove,
// countAt } — changes: [{ name, on }] for each box that was changed — or
// null if cancelled. Enter = Apply, Escape = Cancel.
const AVTT_PROMPT_CONDITION_GROUPS = [
  ["Conditions", ["Blinded", "Charmed", "Deafened", "Exhaustion", "Frightened", "Grappled", "Incapacitated", "Invisible", "Paralyzed", "Petrified", "Poisoned", "Prone", "Restrained", "Stunned", "Unconscious"]],
  ["AboveVTT Statuses", ["Concentration(Reminder)", "Reaction Used", "Flying", "Burning", "Rage", "Blessed", "Baned", "Bloodied", "Advantage", "Disadvantage", "Bardic Inspiration", "Hasted"]]
];

// A condition's icon for the Ask on Screen checklist: the Player Tracker's
// condition and status icons, copied (64 px) into the extension's
// assets/prompt-icons ("Concentration(Reminder)" -> concentration.png,
// "Reaction Used" -> reaction-used.png).
function avttConditionIconUrl(name) {
  const id = document.documentElement.getAttribute("data-avtt-extension-id");
  const file = name.toLowerCase().replace("(reminder)", "").trim().replaceAll(" ", "-");
  return `chrome-extension://${id}/assets/prompt-icons/${file}.png`;
}

// The Custom Markers section: the markers on all the Stream Deck's Custom
// Marker buttons (sent by the plugin, each in its own shade), plus any on
// the selected tokens that no button has, so they can be unticked too.
function avttPromptMarkerList(tokens, markers) {
  const list = [];
  const seen = new Set();
  const add = (marker, onTokenOnly) => {
    const color = String(marker?.color || "").toLowerCase();
    const text = String(marker?.text || "");
    const key = `${color}|${text}`;
    if (!/^#[0-9a-f]{3,8}$/.test(color) || seen.has(key)) return;
    seen.add(key);
    list.push({ ...marker, kind: "marker", color, text, onTokenOnly });
  };
  (Array.isArray(markers) ? markers : []).forEach(marker => add(marker, false));
  avttClearableItems(tokens)
    .filter(item => item.kind === "marker")
    .forEach(item => add({ color: item.name, text: item.text }, true));
  return list;
}

// A marker's name without its leading emoji ("❗️prepared action" ->
// "prepared action"), and its icon: assets/marker-icons/<name>.png with
// spaces as dashes (the Player Tracker's Custom Conditions Icons, 64 px).
function avttMarkerName(text) {
  return String(text || "").replace(/^[^\p{L}\p{N}]+/u, "").trim() || String(text || "");
}

function avttMarkerIconUrl(text) {
  const id = document.documentElement.getAttribute("data-avtt-extension-id");
  const file = avttMarkerName(text).toLowerCase().replace(/\s+/g, "-");
  return `chrome-extension://${id}/assets/marker-icons/${file}.png`;
}

// Ask on Screen's checklist: `kind` "conditions" (the conditions and
// AboveVTT statuses) or "markers" (the Custom Markers).
function avttShowConditionsPrompt(tokens, { kind = "conditions", rounds, countAt, autoRemove, markers = [] } = {}) {
  avttEnsurePromptStyles();
  document.getElementById("avtt-prompt-overlay")?.remove();

  const overlay = document.createElement("div");
  overlay.id = "avtt-prompt-overlay";
  const modal = document.createElement("div");
  modal.className = "avtt-prompt-modal avtt-prompt-modal-wide";
  const heading = document.createElement("div");
  heading.className = "avtt-prompt-title";
  const what = kind === "markers" ? "Custom Markers" : "Conditions";
  heading.textContent = tokens.length > 1 ? `${what} (${tokens.length} tokens)` : `${what}: ${tokens[0]?.options?.name || "Token"}`;

  const scroller = document.createElement("div");
  scroller.className = "avtt-check-list avtt-cond-groups";
  const rows = [];
  const addGroup = groupName => {
    const grid = document.createElement("div");
    grid.className = "avtt-cond-grid";
    if (groupName) {
      const groupHeading = document.createElement("div");
      groupHeading.className = "avtt-cond-group-title";
      groupHeading.textContent = groupName;
      scroller.append(groupHeading);
    }
    scroller.append(grid);
    return grid;
  };
  // One checkbox row: ticked if every token has it, a dash if only some do.
  const addRow = (grid, item, icon, text, note) => {
    const count = tokens.filter(token => item.kind === "marker"
      ? avttTokenHasCondition(token, "customMarker", item.text, { markerColor: item.color, markerText: item.text })
      : avttTokenHasCondition(token, "condition", item.name, {})).length;
    const row = document.createElement("label");
    row.className = "avtt-check-row";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = count === tokens.length;
    box.indeterminate = count > 0 && count < tokens.length;
    const label = document.createElement("span");
    label.className = "avtt-check-label";
    label.textContent = text;
    const extra = document.createElement("span");
    extra.className = "avtt-check-extra";
    extra.textContent = box.indeterminate ? `${count} of ${tokens.length}` : note || "";
    row.append(box, icon, label, extra);
    grid.append(row);
    rows.push({ item, box, startChecked: box.checked, startMixed: box.indeterminate });
  };
  (kind === "markers" ? [] : AVTT_PROMPT_CONDITION_GROUPS).forEach(([groupName, names]) => {
    const grid = addGroup(groupName);
    names.forEach(name => {
      const icon = document.createElement("span");
      icon.className = "avtt-cond-icon";
      const img = document.createElement("img");
      img.alt = "";
      img.addEventListener("error", () => (icon.style.visibility = "hidden"));
      img.src = avttConditionIconUrl(name);
      icon.append(img);
      addRow(grid, { kind: "condition", name }, icon, name);
    });
  });

  const markerList = kind === "markers" ? avttPromptMarkerList(tokens, markers) : [];
  if (markerList.length) {
    const grid = addGroup("");
    markerList.forEach(marker => {
      // Its icon; a marker without one gets a square of its color.
      const icon = document.createElement("span");
      icon.className = "avtt-cond-icon";
      const img = document.createElement("img");
      img.alt = "";
      img.addEventListener("error", () => {
        img.remove();
        icon.classList.add("avtt-marker-swatch");
        icon.style.background = marker.color;
      });
      img.src = avttMarkerIconUrl(marker.text);
      icon.append(img);
      addRow(grid, marker, icon, avttMarkerName(marker.text), marker.onTokenOnly ? "on token" : "");
    });
  } else if (kind === "markers") {
    const empty = document.createElement("div");
    empty.className = "avtt-cond-hint";
    empty.textContent = "No Custom Marker buttons found on the Stream Deck, and none on the selected tokens.";
    scroller.append(empty);
  }

  const fields = document.createElement("div");
  fields.className = "avtt-prompt-fields avtt-cond-fields";
  const field = (text, control) => {
    const wrap = document.createElement("div");
    wrap.className = "avtt-prompt-field";
    const label = document.createElement("label");
    label.className = "avtt-prompt-field-label";
    label.textContent = text;
    wrap.append(label, control);
    return wrap;
  };
  const input = document.createElement("input");
  input.className = "avtt-prompt-input";
  input.type = "number";
  input.min = "0";
  input.step = "1";
  input.placeholder = "No timer";
  input.value = parseInt(rounds, 10) > 0 ? String(parseInt(rounds, 10)) : "";
  const countSelect = document.createElement("select");
  countSelect.className = "avtt-prompt-select";
  countSelect.append(new Option("End of turn", "end"), new Option("Start of turn", "start"));
  countSelect.value = countAt === "start" ? "start" : "end";
  const autoRow = document.createElement("label");
  autoRow.className = "avtt-check-row avtt-cond-auto";
  const autoBox = document.createElement("input");
  autoBox.type = "checkbox";
  autoBox.checked = autoRemove === true;
  autoRow.append(autoBox, document.createTextNode("Remove when the timer runs out"));
  fields.append(field("Duration for added (rounds)", input), field("Count down at", countSelect), autoRow);
  const fieldsHint = document.createElement("div");
  fieldsHint.className = "avtt-cond-hint";
  fieldsHint.textContent = kind === "markers"
    ? "Markers whose button has its own timer use that timer instead."
    : "";

  const error = document.createElement("div");
  error.className = "avtt-prompt-error";
  const buttons = document.createElement("div");
  buttons.className = "avtt-prompt-buttons";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "avtt-prompt-button avtt-prompt-button-cancel";
  cancel.textContent = "Cancel";
  const apply = document.createElement("button");
  apply.type = "button";
  apply.className = "avtt-prompt-button avtt-prompt-button-ok";
  apply.textContent = "Apply";
  buttons.append(cancel, apply);

  // A box counts as changed once it's left its starting state; a mixed
  // box that's untouched leaves each token as it is.
  const changes = () => rows
    .filter(r => r.startMixed ? !r.box.indeterminate : r.box.checked !== r.startChecked)
    .map(r => ({ ...r.item, on: r.box.checked }));
  const update = () => {
    const changed = changes();
    const adds = changed.filter(c => c.on).length;
    const removes = changed.length - adds;
    const bits = [];
    if (adds) bits.push(`+${adds}`);
    if (removes) bits.push(`−${removes}`);
    apply.textContent = bits.length ? `Apply (${bits.join(" ")})` : "Apply";
    error.textContent = "";
  };
  rows.forEach(r => r.box.addEventListener("change", update));

  modal.append(heading, scroller, fields, fieldsHint, error, buttons);
  overlay.append(modal);
  document.body.append(overlay);
  requestAnimationFrame(() => rows[0]?.box.focus());

  return new Promise(resolve => {
    const finish = value => {
      document.removeEventListener("keydown", onKey, true);
      overlay.remove();
      resolve(value);
    };
    const submit = () => {
      const raw = input.value.trim();
      const duration = raw === "" ? 0 : Number(raw);
      if (!Number.isInteger(duration) || duration < 0) {
        error.textContent = "Duration must be a whole number of rounds.";
        input.focus();
        return;
      }
      if (autoBox.checked && !duration) {
        error.textContent = "Enter the rounds for the timer to remove it.";
        input.focus();
        return;
      }
      const changed = changes();
      if (!changed.length) {
        error.textContent = "Tick or untick a condition first.";
        return;
      }
      finish({ changes: changed, duration, autoRemove: autoBox.checked, countAt: countSelect.value });
    };
    const onKey = event => {
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        submit();
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        finish(null);
      }
    };
    input.addEventListener("input", () => (error.textContent = ""));
    cancel.addEventListener("click", () => finish(null));
    apply.addEventListener("click", submit);
    overlay.addEventListener("click", event => {
      if (event.target === overlay) finish(null);
    });
    document.addEventListener("keydown", onKey, true);
  });
}

// Ask on Screen: adds the ticked conditions to the selected tokens that
// don't have them (with the prompt's timer) and takes the unticked ones
// off the tokens that do. Conditions a token keeps keep their timers.
async function avttApplyChosenConditions(cmd, kind = "conditions") {
  const tokens = avttSelectedTokensForPrompt();
  if (!tokens) return;
  const choice = await avttShowConditionsPrompt(tokens, {
    kind,
    rounds: cmd.duration,
    countAt: cmd.countAt,
    autoRemove: cmd.removeOnTurnStart === true,
    markers: cmd.markers
  });
  if (!choice) return;
  const timed = { duration: choice.duration || undefined, removeOnTurnStart: choice.autoRemove, countAt: choice.countAt };
  choice.changes.forEach(item => {
    if (item.kind === "marker") {
      const marker = { mode: "customMarker", markerColor: item.color, markerText: item.text };
      const has = token => avttTokenHasCondition(token, "customMarker", item.text, marker);
      if (item.on) {
        // The marker's button text for its info box, as a press would set.
        if (item.infoText || item.infoTag) {
          avttSetConditionInfo(item.color, { text: item.infoText, title: item.label || item.text, tag: item.infoTag });
        }
        // A marker whose button has a timer keeps it; others use the prompt's.
        const timer = item.duration > 0
          ? { duration: item.duration, removeOnTurnStart: item.removeOnTurnStart === true, countAt: item.countAt === "start" ? "start" : "end" }
          : timed;
        tokens.filter(token => !has(token)).forEach(token => avttToggleConditionOnToken(token, { ...marker, ...timer }, "customMarker", item.text));
      } else {
        tokens.filter(has).forEach(token => avttToggleConditionOnToken(token, marker, "customMarker", item.text));
      }
      return;
    }
    tokens.forEach(token => {
      if (item.on === avttTokenHasCondition(token, "condition", item.name, {})) return;
      avttToggleConditionOnToken(token, { mode: "condition", condition: item.name, ...(item.on ? timed : {}) }, "condition", item.name);
    });
  });
  console.log("toggleCondition (Ask on Screen):", choice.changes.map(c => `${c.on ? "+" : "-"}${c.kind === "marker" ? c.text : c.name}`).join(", "), choice.duration ? `(${choice.duration} rounds, ${choice.countAt} of turn${choice.autoRemove ? ", auto remove" : ""})` : "");
}

function avttShowConditionTimerPrompt({ name, rounds, countAt } = {}) {
  avttEnsurePromptStyles();
  document.getElementById("avtt-prompt-overlay")?.remove();

  const overlay = document.createElement("div");
  overlay.id = "avtt-prompt-overlay";
  const modal = document.createElement("div");
  modal.className = "avtt-prompt-modal";

  const title = document.createElement("div");
  title.className = "avtt-prompt-title";
  title.textContent = `Add ${name || "Condition"}`;

  const fields = document.createElement("div");
  fields.className = "avtt-prompt-fields";
  const field = document.createElement("div");
  field.className = "avtt-prompt-field";
  const label = document.createElement("label");
  label.className = "avtt-prompt-field-label";
  label.textContent = "Duration (rounds)";
  const input = document.createElement("input");
  input.className = "avtt-prompt-input";
  input.type = "number";
  input.min = "0";
  input.step = "1";
  input.placeholder = "No timer";
  input.value = parseInt(rounds, 10) > 0 ? String(parseInt(rounds, 10)) : "";
  field.append(label, input);
  const countField = document.createElement("div");
  countField.className = "avtt-prompt-field";
  const countLabel = document.createElement("label");
  countLabel.className = "avtt-prompt-field-label";
  countLabel.textContent = "Count down at";
  const countSelect = document.createElement("select");
  countSelect.className = "avtt-prompt-select";
  countSelect.append(new Option("End of turn", "end"), new Option("Start of turn", "start"));
  countSelect.value = countAt === "start" ? "start" : "end";
  countField.append(countLabel, countSelect);
  fields.append(field, countField);

  const error = document.createElement("div");
  error.className = "avtt-prompt-error";

  const buttons = document.createElement("div");
  buttons.className = "avtt-prompt-buttons";
  const button = (text, cls) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `avtt-prompt-button ${cls}`;
    b.textContent = text;
    return b;
  };
  const cancelButton = button("Cancel", "avtt-prompt-button-cancel");
  const addButton = button("Add", "avtt-prompt-button-ok");
  const timedButton = button("Add (Remove with Timer)", "avtt-prompt-button-ok");
  buttons.append(cancelButton, addButton, timedButton);

  modal.append(title, fields, error, buttons);
  overlay.append(modal);
  document.body.append(overlay);
  requestAnimationFrame(() => {
    input.focus();
    input.select();
  });

  return new Promise(resolve => {
    const finish = value => {
      document.removeEventListener("keydown", onKey, true);
      overlay.remove();
      resolve(value);
    };
    const roundsValue = () => {
      const raw = input.value.trim();
      if (raw === "") return 0;
      const n = Number(raw);
      return Number.isInteger(n) && n >= 0 ? n : null;
    };
    const submit = autoRemove => {
      const duration = roundsValue();
      if (duration === null) {
        error.textContent = "Duration must be a whole number of rounds.";
        input.focus();
        return;
      }
      if (autoRemove && !duration) {
        error.textContent = "Enter the rounds for the timer to remove it.";
        input.focus();
        return;
      }
      finish({ duration, autoRemove, countAt: countSelect.value });
    };
    const onKey = event => {
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        submit(false);
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        finish(null);
      }
    };
    input.addEventListener("input", () => (error.textContent = ""));
    cancelButton.addEventListener("click", () => finish(null));
    addButton.addEventListener("click", () => submit(false));
    timedButton.addEventListener("click", () => submit(true));
    overlay.addEventListener("click", event => {
      if (event.target === overlay) finish(null);
    });
    document.addEventListener("keydown", onKey, true);
  });
}

// The token's timers that count down at the start of its turns.
function avttStartOfTurnTimers(token) {
  return [
    ...(token?.options?.conditions || []),
    ...(token?.options?.custom_conditions || [])
  ].filter(entry => entry && typeof entry === "object" && entry.avttCountAtStart && !isNaN(parseInt(entry.duration, 10)));
}

// PREV takes back the start of the turn it leaves, so that creature's
// start-of-turn timers go back up by 1. AboveVTT has already marked the
// creature it went back to as current; the one it left is next in order.
function avttUndoTurnStart() {
  const rows = [...document.querySelectorAll("#combat_area tr:not([skipTurn])")];
  const at = rows.findIndex(row => row.getAttribute("data-current") === "1");
  if (at < 0) return;
  const row = rows[(at + 1) % rows.length];
  const token = window.TOKEN_OBJECTS?.[row.getAttribute("data-target")];
  const timers = avttStartOfTurnTimers(token);
  if (!timers.length) return;
  timers.forEach(entry => (entry.duration = parseInt(entry.duration, 10) + 1));
  token.place_sync_persist();
  token.build_conditions(window.jQuery(row), true);
}

// On NEXT, AboveVTT calls adjust_condition_duration (-1) for the creature
// whose turn ends, then adjust_reaction_condition for the one whose turn
// starts (and redraws it after). Start-of-turn timers sit out the first
// and count down in the second. If an AboveVTT version has no
// adjust_reaction_condition, every timer counts at the end of the turn.
function avttInstallConditionAutoRemove() {
  if (window.__avttConditionAutoRemoveWrapped) return;
  const original = window.adjust_condition_duration;
  if (typeof original !== "function") return;
  const turnStart = window.adjust_reaction_condition;
  const hasTurnStart = typeof turnStart === "function";

  window.adjust_condition_duration = function (token, amt) {
    const held = hasTurnStart
      ? avttStartOfTurnTimers(token).map(entry => [entry, entry.duration])
      : [];
    const changed = original.apply(this, arguments);
    try {
      held.forEach(([entry, duration]) => (entry.duration = duration));
      if (amt < 0 && token?.options) avttRemoveExpiredConditions(token);
      if (amt > 0 && hasTurnStart) avttUndoTurnStart();
    } catch (error) {
      console.warn("Auto Remove failed:", error);
    }
    return changed;
  };

  if (hasTurnStart) {
    window.adjust_reaction_condition = function (token) {
      const result = turnStart.apply(this, arguments);
      try {
        const timers = avttStartOfTurnTimers(token);
        if (timers.length) {
          timers.forEach(entry => (entry.duration = parseInt(entry.duration, 10) - 1));
          avttRemoveExpiredConditions(token);
        }
      } catch (error) {
        console.warn("Start of turn timer failed:", error);
      }
      return result;
    };
  } else {
    console.warn("Start of turn timers: AboveVTT's turn start wasn't found, so they count at the end of the turn");
  }
  window.__avttConditionAutoRemoveWrapped = true;
}

function avttCustomConditionToFilename(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") + ".png";
}

function applyCustomConditionIcons() {
  const extensionId = document.documentElement.getAttribute("data-avtt-extension-id");
  if (!extensionId) return;

  document.querySelectorAll("img.condition-img.custom-condition").forEach(img => {
    const title = img.getAttribute("title");
    if (!title) return;

    // Built-in AboveVTT conditions/statuses should keep AboveVTT's own icons.
    if (AVTT_BUILT_IN_CONDITIONS.has(title)) return;

    const filename = avttCustomConditionToFilename(title);
    const customUrl = `chrome-extension://${extensionId}/assets/conditons/${filename}`;

    if (img.src !== customUrl) {
      img.src = customUrl;
    }
  });
}

// The page changes constantly while AboveVTT runs (tokens, dice log,
// animations), so changes are gathered and the icons checked at most once
// every 150 ms instead of once per change. A slow fallback check catches
// anything the observer can't see (e.g. an icon whose title changed).
// Both are kept on window keys so reloading this script can't double them.
const AVTT_CONDITION_ICON_INTERVAL_KEY = "__avttConditionIconInterval";
const AVTT_CONDITION_ICON_OBSERVER_KEY = "__avttConditionIconObserver";
let avttConditionIconsQueued = false;

function queueCustomConditionIcons() {
  if (avttConditionIconsQueued) return;
  avttConditionIconsQueued = true;
  window.setTimeout(() => {
    avttConditionIconsQueued = false;
    applyCustomConditionIcons();
  }, 150);
}

window.clearInterval(window[AVTT_CONDITION_ICON_INTERVAL_KEY]);
window[AVTT_CONDITION_ICON_INTERVAL_KEY] = window.setInterval(
  applyCustomConditionIcons,
  3000
);

window[AVTT_CONDITION_ICON_OBSERVER_KEY]?.disconnect();
window[AVTT_CONDITION_ICON_OBSERVER_KEY] = new MutationObserver(
  queueCustomConditionIcons
);
window[AVTT_CONDITION_ICON_OBSERVER_KEY].observe(document.documentElement, {
  childList: true,
  subtree: true
});
applyCustomConditionIcons();



window.AVTTBridge = {
  token: null,
  monster: null,
  pc: null,
  actionRolls: [],
  actionNames: [],

  async refresh() {
    const tokenId = CURRENTLY_SELECTED_TOKENS?.[0];
    this.token = TOKEN_OBJECTS?.[tokenId] || null;

    this.monster = null;
    this.pc = null;
    this.actionRolls = [];
    this.actionNames = [];

    if (!this.token) return false;

    if (["pc", "myToken"].includes(this.token.options?.itemType)) {
      const characterId = this.token.options.characterId;

      this.pc =
        window.pcs?.find(p => p.characterId === characterId) ||
        this.token.options;

      return true;
    }

    const monsterId =
      this.token.options.monster ||
      this.token.options.stat ||
      this.token.options.itemId;

    let monster = cached_monster_items?.[monsterId]?.monsterData;

    if (!monster) {
      open_selected_token_stat?.();
      await new Promise(resolve => setTimeout(resolve, 2500));
      monster = cached_monster_items?.[monsterId]?.monsterData;
    }

    if (!monster) return false;

    this.monster = monster;

    this.actionRolls = [...new DOMParser()
      .parseFromString(monster.actionsDescription || "", "text/html")
      .querySelectorAll("[data-dicenotation]")]
      .map(el => ({
        name: el.getAttribute("data-rollaction"),
        expression: el.getAttribute("data-dicenotation"),
        rollType: el.getAttribute("data-rolltype"),
        damageType: el.getAttribute("data-rolldamagetype")
      }));

    this.actionNames = [...new Set(this.actionRolls.map(r => r.name).filter(Boolean))];

    return true;
  },

  getDisplayName() {
    return this.pc?.name ||
      this.monster?.name ||
      this.token?.options?.name ||
      "Selected Token";
  },

  getAbilityModifier(ability) {
    if (this.pc) {
      return this.pc.abilities?.find(a => a.name === ability)?.modifier ?? 0;
    }

    const statMap = { str: 1, dex: 2, con: 3, int: 4, wis: 5, cha: 6 };
    const score = this.monster?.stats?.find(s => s.statId === statMap[ability])?.value;

    if (typeof score !== "number") return 0;
    return Math.floor((score - 10) / 2);
  },

  getAbilityScore(ability) {
    if (this.pc) {
      return this.pc.abilities?.find(a => a.name === ability)?.score ?? null;
    }

    const statMap = { str: 1, dex: 2, con: 3, int: 4, wis: 5, cha: 6 };
    return this.monster?.stats?.find(s => s.statId === statMap[ability])?.value ?? null;
  },

  getProficiencyBonus() {
    if (this.pc && typeof this.pc.proficiencyBonus === "number") {
      return this.pc.proficiencyBonus;
    }

    if (typeof this.monster?.proficiencyBonus === "number") {
      return this.monster.proficiencyBonus;
    }

    return 2;
  },

  getSavingThrowBonus(ability) {
    if (this.pc) {
      return this.pc.abilities?.find(a => a.name === ability)?.save
        ?? this.getAbilityModifier(ability);
    }

    return this.getAbilityModifier(ability);
  },

  getInitiativeBonus() {
    const candidates = [
      this.pc?.initiative,
      this.pc?.initiativeBonus,
      this.pc?.stats?.initiative,
      this.monster?.initiative,
      this.monster?.initiativeBonus,
      this.monster?.stats?.initiative,
      this.token?.options?.initiative,
      this.token?.options?.initiativeBonus
    ];

    for (const value of candidates) {
      if (typeof value === "number") return value;

      if (typeof value === "string") {
        const match = value.match(/[+-]?\d+/);
        if (match) return Number(match[0]);
      }
    }

    return this.getAbilityModifier("dex");
  },

  getSkillBonus(skill) {
    const clean = String(skill).toLowerCase().replace(/[^a-z]/g, "");

    if (this.pc) {
      const entry = this.pc.skills?.find(s =>
        String(s.name || "").toLowerCase().replace(/[^a-z]/g, "") === clean
      );

      if (entry && typeof entry.modifier === "number") return entry.modifier;
    }

    const skillAbilityMap = {
      acrobatics: "dex",
      animalhandling: "wis",
      arcana: "int",
      athletics: "str",
      deception: "cha",
      history: "int",
      insight: "wis",
      intimidation: "cha",
      investigation: "int",
      medicine: "wis",
      nature: "int",
      perception: "wis",
      performance: "cha",
      persuasion: "cha",
      religion: "int",
      sleightofhand: "dex",
      stealth: "dex",
      survival: "wis"
    };

    if (this.monster?.skillsHtml) {
      const htmlText = new DOMParser()
        .parseFromString(this.monster.skillsHtml, "text/html")
        .body
        .textContent || "";

      const skillDisplayMap = {
        acrobatics: "Acrobatics",
        animalhandling: "Animal Handling",
        arcana: "Arcana",
        athletics: "Athletics",
        deception: "Deception",
        history: "History",
        insight: "Insight",
        intimidation: "Intimidation",
        investigation: "Investigation",
        medicine: "Medicine",
        nature: "Nature",
        perception: "Perception",
        performance: "Performance",
        persuasion: "Persuasion",
        religion: "Religion",
        sleightofhand: "Sleight of Hand",
        stealth: "Stealth",
        survival: "Survival"
      };

      const displayName = skillDisplayMap[clean];

      if (displayName) {
        const escaped = displayName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const match = htmlText.match(new RegExp(`${escaped}\\s*([+-]\\d+)`, "i"));
        if (match) return Number(match[1]);
      }
    }

    return this.getAbilityModifier(skillAbilityMap[clean] || "dex");
  },

  resolveFormula(formula) {
    const values = {
      str: this.getAbilityModifier("str"),
      dex: this.getAbilityModifier("dex"),
      con: this.getAbilityModifier("con"),
      int: this.getAbilityModifier("int"),
      wis: this.getAbilityModifier("wis"),
      cha: this.getAbilityModifier("cha"),

      strScore: this.getAbilityScore("str"),
      dexScore: this.getAbilityScore("dex"),
      conScore: this.getAbilityScore("con"),
      intScore: this.getAbilityScore("int"),
      wisScore: this.getAbilityScore("wis"),
      chaScore: this.getAbilityScore("cha"),

      pb: this.getProficiencyBonus(),
      initiative: this.getInitiativeBonus(),
      init: this.getInitiativeBonus(),

      strSave: this.getSavingThrowBonus("str"),
      dexSave: this.getSavingThrowBonus("dex"),
      conSave: this.getSavingThrowBonus("con"),
      intSave: this.getSavingThrowBonus("int"),
      wisSave: this.getSavingThrowBonus("wis"),
      chaSave: this.getSavingThrowBonus("cha"),

      acrobatics: this.getSkillBonus("acrobatics"),
      animalHandling: this.getSkillBonus("animalhandling"),
      arcana: this.getSkillBonus("arcana"),
      athletics: this.getSkillBonus("athletics"),
      deception: this.getSkillBonus("deception"),
      history: this.getSkillBonus("history"),
      insight: this.getSkillBonus("insight"),
      intimidation: this.getSkillBonus("intimidation"),
      investigation: this.getSkillBonus("investigation"),
      medicine: this.getSkillBonus("medicine"),
      nature: this.getSkillBonus("nature"),
      perception: this.getSkillBonus("perception"),
      performance: this.getSkillBonus("performance"),
      persuasion: this.getSkillBonus("persuasion"),
      religion: this.getSkillBonus("religion"),
      sleightOfHand: this.getSkillBonus("sleightofhand"),
      stealth: this.getSkillBonus("stealth"),
      survival: this.getSkillBonus("survival"),

      ac: this.token?.options?.armorClass ?? this.pc?.armorClass ?? this.monster?.armorClass ?? 0,
      hp: this.token?.options?.hitPointInfo?.current ?? this.pc?.hitPointInfo?.current ?? 0,
      maxHp: this.token?.options?.hitPointInfo?.maximum ?? this.pc?.hitPointInfo?.maximum ?? 0
    };

    let expression = String(formula || "1d20");

    Object.entries(values).forEach(([key, value]) => {
      const normalized = typeof value === "number" && value >= 0 ? `+${value}` : `${value}`;
      expression = expression.replaceAll(`{${key}}`, normalized);
    });

    return expression
      .replace(/\s+/g, "")
      .replace(/\+\+/g, "+")
      .replace(/\+-/g, "-");
  },

  resolveLabel(label) {
    return String(label || "Selected Token Roll")
      .replaceAll("{name}", this.getDisplayName());
  }
};




const AVTT_TOKEN_STYLES = new Set([
  "circle",
  "square",
  "virtualMiniCircle",
  "virtualMiniSquare",
  "noConstraint",
  "definitelyNotAToken",
  "labelToken",
  "inPersonMini",
  "roof"
]);

const AVTT_HEALTH_VISUALS = {
  aura: {
    healthauratype: "aura",
    enablepercenthpbar: false,
    disableaura: false,
    hidehpbar: false
  },
  auraBloodied50: {
    healthauratype: "aura-bloodied-50",
    enablepercenthpbar: false,
    disableaura: false,
    hidehpbar: false
  },
  conditionBloodied50: {
    healthauratype: "condition-bloodied-50",
    enablepercenthpbar: false,
    disableaura: true,
    hidehpbar: false
  },
  hpMeter: {
    healthauratype: "bar",
    enablepercenthpbar: true,
    disableaura: true,
    hidehpbar: false
  },
  bossMeter: {
    healthauratype: "boss",
    enablepercenthpbar: false,
    disableaura: true,
    hidehpbar: false
  },
  none: {
    healthauratype: "none",
    enablepercenthpbar: false,
    disableaura: true,
    hidehpbar: false
  }
};

function normalizeTokenImageUrl(value) {
  return String(value || "").trim();
}

function applySelectedTokenImage(imageUrl) {
  const url = normalizeTokenImageUrl(imageUrl);

  if (!url) {
    console.warn("applySelectedTokenImage: missing image URL");
    return false;
  }

  const tokenIds = [...(CURRENTLY_SELECTED_TOKENS || [])];

  if (!tokenIds.length) {
    console.warn("No selected tokens to update.");
    return false;
  }

  tokenIds.forEach(id => {
    const token = window.TOKEN_OBJECTS?.[id];
    if (!token) return;

    const existingImages = Array.isArray(token.options.alternativeImages)
      ? [...token.options.alternativeImages]
      : [];

    if (!existingImages.includes(url)) {
      if (
        existingImages.length > 0 &&
        existingImages[existingImages.length - 1] !== ""
      ) {
        existingImages.push("");
      }

      existingImages.push(url);
    }

    token.options.alternativeImages = existingImages;
    token.options.imgsrc = url;

    token.place_sync_persist();

    console.log("applySelectedTokenImage:", {
      token: token.options?.name,
      imgsrc: token.options.imgsrc,
      alternativeImages: token.options.alternativeImages
    });
  });

  return true;
}

function resetSelectedTokenImage() {
  const tokenIds = [...(CURRENTLY_SELECTED_TOKENS || [])];

  if (!tokenIds.length) {
    console.warn("No selected tokens to reset.");
    return false;
  }

  let resetCount = 0;

  tokenIds.forEach(id => {
    const token = window.TOKEN_OBJECTS?.[id];
    if (!token) return;

    let defaultImage = null;

    if (
      token.options?.itemType === "pc" &&
      token.options?.characterId !== undefined
    ) {
      const characterId = String(token.options.characterId);

      const pc = window.pcs?.find(candidate =>
        String(candidate?.characterId) === characterId
      );

      defaultImage = String(pc?.image || "").trim() || null;
    }

    if (!defaultImage && Array.isArray(token.options.alternativeImages)) {
      defaultImage = token.options.alternativeImages.find(image =>
        typeof image === "string" && image.trim()
      ) || null;
    }

    if (!defaultImage) {
      console.warn("resetSelectedTokenImage: no default image found", {
        token: token.options?.name,
        itemType: token.options?.itemType,
        characterId: token.options?.characterId
      });
      return;
    }

    token.options.imgsrc = defaultImage;
    token.place_sync_persist();
    resetCount += 1;

    console.log("resetSelectedTokenImage:", {
      token: token.options?.name,
      imgsrc: token.options.imgsrc
    });
  });

  return resetCount > 0;
}


async function setSelectedTokenHealthVisual(visual) {
  if (visual === "prompt") {
    const tokens = avttSelectedTokensForPrompt();
    if (!tokens) return false;
    visual = await avttShowChoicePrompt({
      title: "Health Visual",
      choices: AVTT_HEALTH_VISUAL_CHOICES,
      current: avttSharedValue(tokens, avttTokenHealthVisual)
    });
    if (visual === null) return false;
  }

  const settings = AVTT_HEALTH_VISUALS[visual];

  if (!settings) {
    console.warn("Invalid token health visual:", visual);
    return false;
  }

  const tokenIds = [...(CURRENTLY_SELECTED_TOKENS || [])];

  if (!tokenIds.length) {
    console.warn("No selected tokens to update.");
    return false;
  }

  tokenIds.forEach(id => {
    const token = window.TOKEN_OBJECTS?.[id];
    if (!token) return;

    token.options.healthauratype = settings.healthauratype;
    token.options.enablepercenthpbar = settings.enablepercenthpbar;
    token.options.disableaura = settings.disableaura;
    token.options.hidehpbar = settings.hidehpbar;

    token.place_sync_persist();

    console.log("setSelectedTokenHealthVisual:", {
      token: token.options?.name,
      visual,
      healthauratype: token.options.healthauratype,
      enablepercenthpbar: token.options.enablepercenthpbar,
      disableaura: token.options.disableaura,
      hidehpbar: token.options.hidehpbar
    });
  });

  return true;
}


const AVTT_TOKEN_STYLE_CHOICES = [
  { value: "circle", label: "Circle" },
  { value: "square", label: "Square" },
  { value: "virtualMiniCircle", label: "Virtual Mini w/ Round Base" },
  { value: "virtualMiniSquare", label: "Virtual Mini w/ Square Base" },
  { value: "noConstraint", label: "No Constraint" },
  { value: "definitelyNotAToken", label: "Definitely Not a Token" },
  { value: "labelToken", label: "Map Pin Token" },
  { value: "inPersonMini", label: "TV Table Mini – Hidden from Players" },
  { value: "roof", label: "Roof" }
];

const AVTT_HEALTH_VISUAL_CHOICES = [
  { value: "aura", label: "Aura" },
  { value: "auraBloodied50", label: "Aura Bloodied 50" },
  { value: "conditionBloodied50", label: "Condition Bloodied 50" },
  { value: "hpMeter", label: "HP Meter" },
  { value: "bossMeter", label: "Boss Meter" },
  { value: "none", label: "None" }
];

// The value all these tokens share, or undefined if they differ.
function avttSharedValue(tokens, read) {
  const values = [...new Set(tokens.map(read))];
  return values.length === 1 ? values[0] : undefined;
}

// Which health visual a token uses, by AboveVTT's health aura type.
function avttTokenHealthVisual(token) {
  const type = token?.options?.healthauratype || "aura";
  return Object.keys(AVTT_HEALTH_VISUALS).find(key => AVTT_HEALTH_VISUALS[key].healthauratype === type);
}

// The selected tokens, or null (with a short notice) when none are.
function avttSelectedTokensForPrompt() {
  const tokens = [...(CURRENTLY_SELECTED_TOKENS || [])]
    .map(id => window.TOKEN_OBJECTS?.[id])
    .filter(Boolean);
  if (tokens.length) return tokens;
  avttShowNoSelectionNotice();
  return null;
}

function avttShowNoSelectionNotice() {
  void avttShowPrompt({ title: "Select a token first", requiresValue: false, autoCloseMs: 1800 });
}

async function setSelectedTokenStyle(style) {
  if (style === "prompt") {
    const tokens = avttSelectedTokensForPrompt();
    if (!tokens) return false;
    style = await avttShowChoicePrompt({
      title: "Token Style",
      choices: AVTT_TOKEN_STYLE_CHOICES,
      current: avttSharedValue(tokens, token => token.options?.tokenStyleSelect || "circle")
    });
    if (style === null) return false;
  }

  const tokenStyle = String(style || "");

  if (!AVTT_TOKEN_STYLES.has(tokenStyle)) {
    console.warn("Invalid token style:", style);
    return false;
  }

  const tokenIds = [...(CURRENTLY_SELECTED_TOKENS || [])];

  if (!tokenIds.length) {
    console.warn("No selected tokens to restyle.");
    return false;
  }

  tokenIds.forEach(id => {
    const token = window.TOKEN_OBJECTS?.[id];
    if (!token) return;

    token.options.tokenStyleSelect = tokenStyle;

    // AboveVTT also uses this legacy boolean for square tokens.
    token.options.square = tokenStyle === "square";

    token.place_sync_persist();

    console.log("setSelectedTokenStyle:", {
      token: token.options?.name,
      tokenStyleSelect: token.options.tokenStyleSelect
    });
  });

  return true;
}


const AVTT_TOKEN_SIZES = [
  { value: 0.5, label: "Tiny" },
  { value: 1, label: "Small / Medium" },
  { value: 2, label: "Large" },
  { value: 3, label: "Huge" },
  { value: 4, label: "Gargantuan" }
];

// A token's size in grid squares (1 = Medium).
function avttTokenSizeSquares(token) {
  const squares = parseFloat(token?.options?.gridSquares);
  if (squares > 0) return squares;
  const pixels = parseFloat(token?.options?.size);
  const grid = parseFloat(window.CURRENT_SCENE_DATA?.hpps);
  return pixels > 0 && grid > 0 ? pixels / grid : 1;
}

// The next size up (step 1) or down (step -1) from the token's size; its
// own size at the ends (Tiny, Gargantuan).
function avttSteppedTokenSize(token, step) {
  const current = avttTokenSizeSquares(token);
  const sizes = AVTT_TOKEN_SIZES.map(size => size.value);
  const next = step > 0
    ? sizes.find(size => size > current + 0.001)
    : [...sizes].reverse().find(size => size < current - 0.001);
  return next ?? current;
}

// size: squares (0.5-4), or "increase" / "decrease" one size per token,
// or "prompt" to pick the size on screen.
async function setSelectedTokenSize(sizeSquares) {
  const tokenIds = [...(CURRENTLY_SELECTED_TOKENS || [])];

  if (!tokenIds.length) {
    console.warn("No selected tokens to resize.");
    if (sizeSquares === "prompt") avttShowNoSelectionNotice();
    return false;
  }

  let target = sizeSquares;
  if (target === "prompt") {
    const tokens = tokenIds.map(id => TOKEN_OBJECTS?.[id]).filter(Boolean);
    target = await avttShowChoicePrompt({
      title: "Token Size",
      choices: AVTT_TOKEN_SIZES,
      current: avttSharedValue(tokens, avttTokenSizeSquares)
    });
    if (target === null) return false;
  }

  const step = target === "increase" ? 1 : target === "decrease" ? -1 : 0;
  if (!step && !AVTT_TOKEN_SIZES.some(size => size.value === Number(target))) {
    console.warn("Invalid token size:", sizeSquares);
    return false;
  }

  for (const tokenId of tokenIds) {
    const token = TOKEN_OBJECTS?.[tokenId];
    if (!token) continue;

    const newSize = step ? avttSteppedTokenSize(token, step) : Number(target);
    token.options.gridSquares = newSize;
    token.options.tokenSize = newSize;
    token.options.imageSize = 1;
    token.options.size = CURRENT_SCENE_DATA.hpps * newSize;

    token.throttlePlace?.();
    token.debounceSyncMessage?.();

    console.log("Resized token:", token.options?.name, newSize);
  }

  do_draw_selected_token_bounding_box?.();
  draw_selected_token_bounding_box?.();

  return true;
}

function selectTokenByName(tokenName) {
  const wanted = String(tokenName || "").trim().toLowerCase();
  if (!wanted) return false;

  const entry = Object.entries(TOKEN_OBJECTS || {}).find(([id, token]) =>
    String(token.options?.name || "").trim().toLowerCase() === wanted
  );

  if (!entry) {
    console.warn("selectTokenByName: token not found", tokenName);
    return false;
  }

  const [tokenId, token] = entry;

  try {
    deselect_all_tokens?.();

    CURRENTLY_SELECTED_TOKENS.splice(0, CURRENTLY_SELECTED_TOKENS.length, tokenId);
    token.selected = true;

    do_draw_selected_token_bounding_box?.();
    draw_selected_token_bounding_box?.();

    const tokenLeft = parseFloat(token.options?.left || "0");
    const tokenTop = parseFloat(token.options?.top || "0");
    const tokenSize = Number(token.options?.size || 100);

    const mapX = tokenLeft + tokenSize / 2;
    const mapY = tokenTop + tokenSize / 2;
    const viewPoint = convert_point_from_map_to_view(mapX, mapY);
    const center = center_of_view();

    const centerOffsetX = center.x - window.scrollX;
    const centerOffsetY = center.y - window.scrollY;

    window.scrollTo({
      left: Math.max(0, viewPoint.x - centerOffsetX),
      top: Math.max(0, viewPoint.y - centerOffsetY),
      behavior: "smooth"
    });

    console.log("Selected and centered token:", token.options?.name, tokenId);
    return true;
  } catch (err) {
    console.error("selectTokenByName error:", err);
    return false;
  }
}

const AVTT_PC_ROLL_SETTING_RULES = {
  versatile: {
    values: new Set([
      "both",
      "1",
      "2"
    ])
  },

  crit: {
    values: new Set([
      "0",
      "1",
      "2",
      "3"
    ])
  },

  critRange: {
    validate(value) {
      const number =
        Number(value);

      return (
        Number.isInteger(number) &&
        number >= 1 &&
        number <= 20
      );
    }
  },

  hitRoll: {},
  damageRoll: {},
  checkRoll: {},
  saveRoll: {}
};

function avttGetSelectedPcRollSettingsContext() {
  const pcContext =
    avttGetSelectedPcContext();

  const characterId =
    String(
      pcContext.characterId
    );

  const storageKey =
    "CHARACTER_AVTT_SETTINGS" +
    characterId;

  let settings =
    {};

  try {
    const storedSettings =
      window.localStorage.getItem(
        storageKey
      );

    if (storedSettings) {
      const parsedSettings =
        JSON.parse(
          storedSettings
        );

      if (
        parsedSettings &&
        typeof parsedSettings ===
          "object"
      ) {
        settings =
          parsedSettings;
      }
    }
  } catch (error) {
    console.warn(
      "Unable to read PC roll settings:",
      error
    );
  }

  const sheetFrames =
    [
      ...document.querySelectorAll(
        "#sheet iframe"
      )
    ];

  const characterFrame =
    sheetFrames.find(frame => {
      const sheetUrl =
        String(
          frame.getAttribute(
            "data-sheet_url"
          ) ||
          frame.getAttribute(
            "src"
          ) ||
          frame.src ||
          ""
        );

      return sheetUrl.includes(
        `/characters/${characterId}`
      );
    }) ||
    null;

  const characterWindow =
    characterFrame?.contentWindow ||
    null;

  if (
    characterWindow
      ?.CHARACTER_AVTT_SETTINGS &&
    typeof characterWindow
      .CHARACTER_AVTT_SETTINGS ===
      "object"
  ) {
    settings = {
      ...settings,
      ...characterWindow
        .CHARACTER_AVTT_SETTINGS
    };
  }

  return {
    ...pcContext,
    characterId,
    storageKey,
    settings,
    characterFrame,
    characterWindow
  };
}

function avttApplyPcRollSetting(
  cmd
) {
  const setting =
    String(
      cmd.setting ||
      ""
    ).trim();

  const rule =
    AVTT_PC_ROLL_SETTING_RULES[
      setting
    ];

  if (!rule) {
    throw new Error(
      `Unsupported PC roll setting: ${setting}`
    );
  }

  const value =
    String(
      cmd.value ??
      ""
    );

  if (
    rule.values &&
    !rule.values.has(value)
  ) {
    throw new Error(
      `Invalid value for ${setting}: ${value}`
    );
  }

  if (
    rule.validate &&
    !rule.validate(value)
  ) {
    throw new Error(
      `Invalid value for ${setting}: ${value}`
    );
  }

  const {
    characterId,
    storageKey,
    settings,
    characterWindow
  } =
    avttGetSelectedPcRollSettingsContext();

  settings[setting] =
    value;

  window.localStorage.setItem(
    storageKey,
    JSON.stringify(settings)
  );

  let control =
    null;

  if (characterWindow) {
    if (
      characterWindow
        .CHARACTER_AVTT_SETTINGS &&
      typeof characterWindow
        .CHARACTER_AVTT_SETTINGS ===
        "object"
    ) {
      characterWindow
        .CHARACTER_AVTT_SETTINGS[
          setting
        ] =
        value;
    }

    try {
      characterWindow.localStorage.setItem(
        storageKey,
        JSON.stringify(settings)
      );
    } catch (error) {
      console.warn(
        "Unable to synchronize character-frame roll settings:",
        error
      );
    }

    control =
      characterWindow.document
        ?.querySelector(
          `[data-option-name="${setting}"] select, ` +
          `[data-option-name="${setting}"] input`
        ) ||
      null;

    if (control) {
      const jq =
        characterWindow.jQuery ||
        characterWindow.$;

      if (typeof jq === "function") {
        jq(control)
          .val(value)
          .trigger("change");
      } else {
        control.value =
          value;

        control.dispatchEvent(
          new Event(
            "change",
            {
              bubbles: true
            }
          )
        );
      }
    }
  }

  console.log(
    "applyPcRollSetting:",
    {
      characterId,
      setting,
      value,
      sheetOpen:
        Boolean(characterWindow),
      popupSynchronized:
        Boolean(control)
    }
  );

  return {
    characterId,
    setting,
    value
  };
}


function avttGetPcRollBuffCatalog() {
  const iframeCandidates = [
    document.querySelector(
      "#sheet iframe"
    ),
    ...document.querySelectorAll(
      "iframe"
    )
  ].filter(
    (frame, index, frames) =>
      frame &&
      frames.indexOf(frame) === index
  );

  const sheetFrame =
    iframeCandidates.find(frame => {
      try {
        const frameDocument =
          frame.contentDocument;

        const frameWindow =
          frame.contentWindow;

        return Boolean(
          frameDocument &&
          (
            typeof frameWindow
              ?.rebuild_buffs ===
              "function" ||
            frameDocument.querySelector(
              "[data-buff]"
            ) ||
            frameDocument.querySelector(
              "#avtt-buff-options"
            )
          )
        );
      } catch {
        return false;
      }
    });

  if (!sheetFrame) {
    throw new Error(
      "Could not find the open player character sheet or its Roll Buff controls."
    );
  }

  const sheetDocument =
    sheetFrame.contentDocument;

  const sheetWindow =
    sheetFrame.contentWindow;

  if (
    !sheetDocument ||
    !sheetWindow
  ) {
    throw new Error(
      "The player character sheet is not ready yet."
    );
  }

  if (
    typeof sheetWindow
      .rebuild_buffs ===
      "function"
  ) {
    const existingMenus =
      [
        ...sheetDocument.querySelectorAll(
          "#avtt-buff-options"
        )
      ];

    existingMenus
      .slice(1)
      .forEach(menu =>
        menu.remove()
      );

    sheetWindow.rebuild_buffs(
      existingMenus.length ===
        0
    );
  }

  const categories =
    [
      ...sheetDocument.querySelectorAll(
        "ul"
      )
    ]
      .filter(list =>
        list.querySelector(
          "[data-buff]"
        )
      )
      .map(list => {
        const children =
          [...list.children];

        const category =
          String(
            children[0]?.innerText ||
            list.id ||
            "Other"
          )
            .replace(/\s+/g, " ")
            .trim();

        const buffs =
          children
            .slice(1)
            .map(item => {
              const control =
                item.querySelector(
                  "[data-buff]"
                );

              if (!control) {
                return null;
              }

              const name =
                String(
                  control.dataset
                    .buff ||
                  ""
                ).trim();

              if (!name) {
                return null;
              }

              const label =
                String(
                  item.querySelector(
                    `label[for="${CSS.escape(
                      control.id
                    )}"]`
                  )?.textContent ||
                  name
                )
                  .replace(/\s+/g, " ")
                  .trim();

              if (
                control.tagName ===
                "SELECT"
              ) {
                return {
                  name,
                  label,
                  type:
                    "select",

                  options:
                    [
                      ...control.options
                    ]
                      .filter(option =>
                        option.value !==
                        "0"
                      )
                      .map(option => ({
                        value:
                          String(
                            option.value
                          ),

                        label:
                          String(
                            option.textContent ||
                            option.value
                          )
                            .replace(/\s+/g, " ")
                            .trim()
                      }))
                };
              }

              return {
                name,
                label,
                type:
                  "checkbox",
                options: []
              };
            })
            .filter(Boolean);

        return {
          id:
            String(
              list.id ||
              ""
            ),

          category,
          buffs
        };
      })
      .filter(category =>
        category.buffs.length >
          0 &&
        !new Set([
          "Favorite",
          "Class",
          "Species"
        ]).has(
          category.category
        )
      );

  return {
    generatedAt:
      Date.now(),

    categoryCount:
      categories.length,

    buffCount:
      categories.reduce(
        (total, category) =>
          total +
          category.buffs.length,
        0
      ),

    categories
  };
}

function avttApplyPcRollBuff(
  cmd
) {
  const {
    characterId
  } =
    avttGetSelectedPcContext();

  const buff =
    String(
      cmd.buff ||
      ""
    ).trim();

  if (!buff) {
    throw new Error(
      "A roll buff name is required."
    );
  }

  const value =
    cmd.value === undefined ||
    cmd.value === null
      ? null
      : String(cmd.value);

  const enabled =
    cmd.enabled !== false &&
    value !== "0";

  const storageKey =
    "rollBuffs" +
    characterId;

  let currentBuffs = [];

  try {
    const stored =
      JSON.parse(
        localStorage.getItem(
          storageKey
        ) ||
        "[]"
      );

    if (Array.isArray(stored)) {
      currentBuffs =
        stored;
    }
  } catch {
    currentBuffs = [];
  }

  const nextBuffs =
    currentBuffs.filter(entry => {
      if (Array.isArray(entry)) {
        return (
          String(entry[0]) !==
          buff
        );
      }

      return (
        String(entry) !==
        buff
      );
    });

  if (enabled) {
    if (
      value !== null &&
      value !== "" &&
      value !== "on"
    ) {
      nextBuffs.push([
        buff,
        value
      ]);
    } else {
      nextBuffs.push(
        buff
      );
    }
  }

  localStorage.setItem(
    storageKey,
    JSON.stringify(
      nextBuffs
    )
  );

  const characterFrame =
    [
      ...document.querySelectorAll(
        "#sheet iframe"
      )
    ].find(frame => {
      const sheetUrl =
        String(
          frame.getAttribute(
            "data-sheet_url"
          ) ||
          frame.getAttribute(
            "src"
          ) ||
          frame.src ||
          ""
        );

      return sheetUrl.includes(
        `/characters/${characterId}`
      );
    }) ||
    null;

  let uiSynchronized =
    false;

  if (
    characterFrame?.contentWindow
  ) {
    const characterWindow =
      characterFrame.contentWindow;

    characterWindow.rollBuffs =
      [...nextBuffs];

    const control =
      characterWindow.document
        .getElementById(
          `buff_${buff}`
        );

    const jq =
      characterWindow.jQuery ||
      characterWindow.$;

    if (control) {
      if (
        control.tagName ===
        "SELECT"
      ) {
        const controlValue =
          enabled
            ? value || "0"
            : "0";

        if (
          typeof jq ===
          "function"
        ) {
          jq(control)
            .val(controlValue);
        } else {
          control.value =
            controlValue;
        }
      } else if (
        control.type ===
        "checkbox"
      ) {
        if (
          typeof jq ===
          "function"
        ) {
          jq(control)
            .prop(
              "checked",
              enabled
            );
        } else {
          control.checked =
            enabled;
        }
      }

      uiSynchronized =
        true;
    }
  }

  console.log(
    "applyPcRollBuff:",
    {
      characterId:
        String(characterId),
      buff,
      enabled,
      value,
      uiSynchronized,
      rollBuffs:
        nextBuffs
    }
  );

  return {
    characterId:
      String(characterId),
    buff,
    enabled,
    value,
    rollBuffs:
      nextBuffs
  };
}


function avttApplyPcRollBuff(
  cmd
) {
  const {
    characterId
  } =
    avttGetSelectedPcContext();

  const buff =
    String(
      cmd.buff ||
      ""
    ).trim();

  if (!buff) {
    throw new Error(
      "A roll buff name is required."
    );
  }

  const value =
    cmd.value === undefined ||
    cmd.value === null
      ? null
      : String(cmd.value);

  const enabled =
    cmd.enabled !== false &&
    value !== "0";

  const storageKey =
    "rollBuffs" +
    characterId;

  let currentBuffs = [];

  try {
    const stored =
      JSON.parse(
        localStorage.getItem(
          storageKey
        ) ||
        "[]"
      );

    if (Array.isArray(stored)) {
      currentBuffs =
        stored;
    }
  } catch {
    currentBuffs = [];
  }

  const nextBuffs =
    currentBuffs.filter(entry => {
      if (Array.isArray(entry)) {
        return (
          String(entry[0]) !==
          buff
        );
      }

      return (
        String(entry) !==
        buff
      );
    });

  if (enabled) {
    if (
      value !== null &&
      value !== "" &&
      value !== "on"
    ) {
      nextBuffs.push([
        buff,
        value
      ]);
    } else {
      nextBuffs.push(
        buff
      );
    }
  }

  localStorage.setItem(
    storageKey,
    JSON.stringify(
      nextBuffs
    )
  );

  const characterFrame =
    [
      ...document.querySelectorAll(
        "#sheet iframe"
      )
    ].find(frame => {
      const sheetUrl =
        String(
          frame.getAttribute(
            "data-sheet_url"
          ) ||
          frame.getAttribute(
            "src"
          ) ||
          frame.src ||
          ""
        );

      return sheetUrl.includes(
        `/characters/${characterId}`
      );
    }) ||
    null;

  let uiSynchronized =
    false;

  if (
    characterFrame?.contentWindow
  ) {
    const characterWindow =
      characterFrame.contentWindow;

    characterWindow.rollBuffs =
      [...nextBuffs];

    const control =
      characterWindow.document
        .getElementById(
          `buff_${buff}`
        );

    const jq =
      characterWindow.jQuery ||
      characterWindow.$;

    if (control) {
      if (
        control.tagName ===
        "SELECT"
      ) {
        const controlValue =
          enabled
            ? value || "0"
            : "0";

        if (
          typeof jq ===
          "function"
        ) {
          jq(control)
            .val(controlValue);
        } else {
          control.value =
            controlValue;
        }
      } else if (
        control.type ===
        "checkbox"
      ) {
        if (
          typeof jq ===
          "function"
        ) {
          jq(control)
            .prop(
              "checked",
              enabled
            );
        } else {
          control.checked =
            enabled;
        }
      }

      uiSynchronized =
        true;
    }
  }

  console.log(
    "applyPcRollBuff:",
    {
      characterId:
        String(characterId),
      buff,
      enabled,
      value,
      uiSynchronized,
      rollBuffs:
        nextBuffs
    }
  );

  return {
    characterId:
      String(characterId),
    buff,
    enabled,
    value,
    rollBuffs:
      nextBuffs
  };
}


function avttApplyPcRollBuff(
  cmd
) {
  const {
    characterId
  } =
    avttGetSelectedPcContext();

  const buff =
    String(
      cmd.buff ||
      ""
    ).trim();

  if (!buff) {
    throw new Error(
      "A roll buff name is required."
    );
  }

  const value =
    cmd.value === undefined ||
    cmd.value === null
      ? null
      : String(cmd.value);

  const enabled =
    cmd.enabled !== false &&
    value !== "0";

  const storageKey =
    "rollBuffs" +
    characterId;

  let currentBuffs = [];

  try {
    const stored =
      JSON.parse(
        localStorage.getItem(
          storageKey
        ) ||
        "[]"
      );

    if (Array.isArray(stored)) {
      currentBuffs =
        stored;
    }
  } catch {
    currentBuffs = [];
  }

  const nextBuffs =
    currentBuffs.filter(entry => {
      if (Array.isArray(entry)) {
        return (
          String(entry[0]) !==
          buff
        );
      }

      return (
        String(entry) !==
        buff
      );
    });

  if (enabled) {
    if (
      value !== null &&
      value !== "" &&
      value !== "on"
    ) {
      nextBuffs.push([
        buff,
        value
      ]);
    } else {
      nextBuffs.push(
        buff
      );
    }
  }

  localStorage.setItem(
    storageKey,
    JSON.stringify(
      nextBuffs
    )
  );

  const characterFrame =
    [
      ...document.querySelectorAll(
        "#sheet iframe"
      )
    ].find(frame => {
      const sheetUrl =
        String(
          frame.getAttribute(
            "data-sheet_url"
          ) ||
          frame.getAttribute(
            "src"
          ) ||
          frame.src ||
          ""
        );

      return sheetUrl.includes(
        `/characters/${characterId}`
      );
    }) ||
    null;

  let uiSynchronized =
    false;

  if (
    characterFrame?.contentWindow
  ) {
    const characterWindow =
      characterFrame.contentWindow;

    characterWindow.rollBuffs =
      [...nextBuffs];

    const control =
      characterWindow.document
        .getElementById(
          `buff_${buff}`
        );

    const jq =
      characterWindow.jQuery ||
      characterWindow.$;

    if (control) {
      if (
        control.tagName ===
        "SELECT"
      ) {
        const controlValue =
          enabled
            ? value || "0"
            : "0";

        if (
          typeof jq ===
          "function"
        ) {
          jq(control)
            .val(controlValue);
        } else {
          control.value =
            controlValue;
        }
      } else if (
        control.type ===
        "checkbox"
      ) {
        if (
          typeof jq ===
          "function"
        ) {
          jq(control)
            .prop(
              "checked",
              enabled
            );
        } else {
          control.checked =
            enabled;
        }
      }

      uiSynchronized =
        true;
    }
  }

  console.log(
    "applyPcRollBuff:",
    {
      characterId:
        String(characterId),
      buff,
      enabled,
      value,
      uiSynchronized,
      rollBuffs:
        nextBuffs
    }
  );

  return {
    characterId:
      String(characterId),
    buff,
    enabled,
    value,
    rollBuffs:
      nextBuffs
  };
}

window.addEventListener("message", (event) => {
  if (event.data?.type !== "AVTT_BRIDGE_ROLL") return;

  const roll = event.data.roll;
  console.log("AVTT injected roll:", roll);

  // Use AboveVTT's native DiceRoll path so 3D dice and pending/fulfilled messages work.
  const diceRoll = new DiceRoll(
    roll.expression,
    roll.action || "Stream Deck",
    roll.rollType === "custom" ? "roll" : (roll.rollType || "roll"),
    roll.displayName || window.PLAYER_NAME || "Stream Deck",
    roll.imgUrl || window.PLAYER_IMG || undefined,
    roll.entityType || undefined,
    roll.entityId || undefined
  );

  if (roll.damageType) {
    window.diceRoller.roll(
      diceRoll,
      undefined,
      undefined,
      undefined,
      undefined,
      roll.damageType
    );
  } else {
    window.diceRoller.roll(diceRoll);
  }
});

function avttFindCharacterSheetFrame() {
  return [
    ...document.querySelectorAll("iframe")
  ].find(frame =>
    String(frame.src || "")
      .includes("/characters/")
  ) || null;
}

function avttSetReactInputValue(
  input,
  newValue
) {
  if (!input) {
    throw new Error(
      "D&D Beyond input was not found"
    );
  }

  const frameWindow =
    input.ownerDocument.defaultView;

  const oldValue =
    input.value;

  const prototype =
    Object.getPrototypeOf(input);

  const valueSetter =
    Object.getOwnPropertyDescriptor(
      prototype,
      "value"
    )?.set;

  if (!valueSetter) {
    throw new Error(
      "D&D Beyond input value setter was not found"
    );
  }

  input.focus();

  valueSetter.call(
    input,
    String(newValue)
  );

  const tracker =
    input._valueTracker;

  if (tracker) {
    tracker.setValue(oldValue);
  }

  input.dispatchEvent(
    new frameWindow.InputEvent(
      "input",
      {
        bubbles: true,
        inputType: "insertText",
        data: String(newValue)
      }
    )
  );

  input.dispatchEvent(
    new frameWindow.Event(
      "change",
      {
        bubbles: true
      }
    )
  );

  input.dispatchEvent(
    new frameWindow.KeyboardEvent(
      "keydown",
      {
        key: "Enter",
        code: "Enter",
        bubbles: true
      }
    )
  );

  input.dispatchEvent(
    new frameWindow.KeyboardEvent(
      "keyup",
      {
        key: "Enter",
        code: "Enter",
        bubbles: true
      }
    )
  );

  input.blur();

  return input.value;
}

function avttFindDdbCustomizeRow(
  documentObject,
  label
) {
  return [
    ...documentObject.querySelectorAll(
      ".ct-value-editor__property"
    )
  ].find(row =>
    String(
      row.querySelector(
        ".ct-value-editor__property-label"
      )?.textContent || ""
    ).trim() === label
  ) || null;
}

function avttApplyNumberOperation(
  currentValue,
  operation,
  amount
) {
  const current =
    Number(currentValue || 0);

  switch (operation) {
    case "add":
      return current + amount;

    case "subtract":
      return current - amount;

    case "multiply":
      return current * amount;

    case "divide":
      if (amount === 0) {
        throw new Error(
          "Cannot divide by zero"
        );
      }

      return current / amount;

    case "set":
    default:
      return amount;
  }
}

function avttEditOpenDdbAcField({
  fieldLabel,
  operation,
  value,
  sourceNote
}) {
  const frame =
    avttFindCharacterSheetFrame();

  const documentObject =
    frame?.contentDocument;

  if (!frame || !documentObject) {
    throw new Error(
      "Open the selected PC character sheet first"
    );
  }

  const row =
    avttFindDdbCustomizeRow(
      documentObject,
      fieldLabel
    );

  if (!row) {
    throw new Error(
      `Open Armor Class and expand Customize. Field not found: ${fieldLabel}`
    );
  }

  const valueInput =
    row.querySelector(
      ".ct-value-editor__property-value input"
    );

  const sourceInput =
    row.querySelector(
      ".ct-value-editor__property-source input"
    );

  if (!valueInput) {
    throw new Error(
      `Value input not found for: ${fieldLabel}`
    );
  }

  const nextValue =
    avttApplyNumberOperation(
      valueInput.value,
      operation,
      Number(value)
    );

  avttSetReactInputValue(
    valueInput,
    nextValue
  );

  if (sourceInput) {
    avttSetReactInputValue(
      sourceInput,
      sourceNote || ""
    );
  }

  return {
    fieldLabel,
    operation,
    previousValue:
      valueInput.dataset
        ?.avttPreviousValue ?? null,
    value:
      valueInput.value,
    sourceNote:
      sourceInput?.value || ""
  };
}

function avttGetFreshCobaltToken() {
  return new Promise(
    (resolve, reject) => {
      if (
        typeof window.get_cobalt_token !==
        "function"
      ) {
        reject(
          new Error(
            "AboveVTT get_cobalt_token() was not found"
          )
        );
        return;
      }

      let finished = false;

      const timeout =
        window.setTimeout(() => {
          if (finished) return;

          finished = true;

          reject(
            new Error(
              "Timed out requesting D&D Beyond authentication"
            )
          );
        }, 15000);

      try {
        window.get_cobalt_token(
          token => {
            if (finished) return;

            finished = true;

            window.clearTimeout(
              timeout
            );

            if (
              typeof token !== "string" ||
              token.length < 100
            ) {
              reject(
                new Error(
                  "AboveVTT returned an invalid cobalt token"
                )
              );
              return;
            }

            resolve(token);
          }
        );
      } catch (error) {
        if (finished) return;

        finished = true;

        window.clearTimeout(
          timeout
        );

        reject(error);
      }
    }
  );
}


function avttGetSelectedPcContext() {
  const selectedTokenId =
    Array.isArray(
      CURRENTLY_SELECTED_TOKENS
    )
      ? CURRENTLY_SELECTED_TOKENS[0]
      : null;

  const selectedToken =
    selectedTokenId
      ? window.TOKEN_OBJECTS?.[
          selectedTokenId
        ]
      : null;

  if (!selectedToken) {
    throw new Error(
      "Select a PC token first"
    );
  }

  if (
    selectedToken.options?.itemType !==
      "pc"
  ) {
    throw new Error(
      "The selected token is not a PC"
    );
  }

  const characterId =
    Number(
      selectedToken.options
        ?.characterId
    );

  if (
    !Number.isFinite(characterId) ||
    characterId <= 0
  ) {
    throw new Error(
      "The selected PC has no valid character ID"
    );
  }

  const pcData =
    (window.pcs || []).find(entry =>
      String(entry.characterId) ===
        String(characterId) ||
      entry.name ===
        selectedToken.options?.name
    ) || null;

  return {
    selectedTokenId,
    selectedToken,
    characterId,
    pcData
  };
}

function avttApplyNumericOperation({
  currentValue,
  operation,
  requestedValue,
  label
}) {
  const current =
    Number(currentValue);

  const requested =
    Number(requestedValue);

  if (!Number.isFinite(requested)) {
    throw new Error(
      `Invalid ${label} value: ${requestedValue}`
    );
  }

  if (
    operation !== "set" &&
    !Number.isFinite(current)
  ) {
    throw new Error(
      `The selected PC has no valid current ${label}`
    );
  }

  switch (operation) {
    case "add":
      return current + requested;

    case "subtract":
      return current - requested;

    case "multiply":
      return current * requested;

    case "divide":
      if (requested === 0) {
        throw new Error(
          `Cannot divide ${label} by zero`
        );
      }

      return current / requested;

    case "set":
    default:
      return requested;
  }
}

async function avttDdbCharacterRequest({
  url,
  method = "PUT",
  payload
}) {
  const cobaltToken =
    await avttGetFreshCobaltToken();

  const response =
    await fetch(
      url,
      {
        method,

        credentials:
          "include",

        headers: {
          "Accept":
            "application/json, text/plain, */*",

          "Authorization":
            `Bearer ${cobaltToken}`,

          "Content-Type":
            "application/json"
        },

        body:
          JSON.stringify(payload)
      }
    );

  const responseText =
    await response.text();

  if (!response.ok) {
    throw new Error(
      `D&D Beyond returned ${response.status}: ` +
      responseText.slice(
        0,
        500
      )
    );
  }

  return {
    status:
      response.status,

    responseText
  };
}

function avttRefreshDdbCharacter(
  characterId
) {
  window.setTimeout(
    () => {
      window.update_pc_with_api_call?.(
        String(characterId)
      );
    },
    750
  );

  window.setTimeout(
    () => {
      window.update_pc_with_api_call?.(
        String(characterId)
      );
    },
    2500
  );
}

async function avttApplyArmorClassEffect(
  cmd
) {
  const {
    selectedToken,
    characterId
  } =
    avttGetSelectedPcContext();

  const fieldTypeIds = {
    "Override AC": 1,
    "Additional Magic Bonus": 2,
    "Additional Misc Bonus": 3,
    "Override Base Armor + DEX": 4
  };

  const fieldLabel =
    Object.hasOwn(
      fieldTypeIds,
      cmd.acField
    )
      ? cmd.acField
      : "Override AC";

  const typeId =
    fieldTypeIds[fieldLabel];

  const requestedValue =
    Number(cmd.value);

  const operation =
    String(
      cmd.operation || "set"
    );

  let apiValue =
    requestedValue;

  /*
   * Mathematical operations on Override AC use the
   * currently synchronized total AC.
   *
   * Bonus fields are direct values, because AboveVTT
   * currently does not expose each individual custom
   * bonus field separately.
   */
  if (
    fieldLabel === "Override AC"
  ) {
    apiValue =
      avttApplyNumericOperation({
        currentValue:
          selectedToken.options
            ?.armorClass,

        operation,

        requestedValue,

        label:
          "Armor Class"
      });
  } else if (
    !Number.isFinite(
      requestedValue
    )
  ) {
    throw new Error(
      `Invalid AC value: ${cmd.value}`
    );
  }

  apiValue =
    Math.round(apiValue);

  const payload = {
    characterId,
    typeId,
    value:
      apiValue,
    notes:
      String(
        cmd.effectName || ""
      ),
    valueId:
      null,
    valueTypeId:
      null,
    contextId:
      null,
    contextTypeId:
      null,
    partyId:
      null
  };

  const result =
    await avttDdbCharacterRequest({
      url:
        "https://character-service.dndbeyond.com/character/v5/custom/value",

      method:
        "PUT",

      payload
    });

  console.log(
    "applyPcStatEffect: direct D&D Beyond AC update succeeded",
    {
      character:
        selectedToken.options?.name,

      characterId,
      fieldLabel,
      typeId,
      operation,
      requestedValue,
      apiValue,

      notes:
        payload.notes,

      status:
        result.status,

      response:
        result.responseText.slice(
          0,
          500
        )
    }
  );

  avttRefreshDdbCharacter(
    characterId
  );
}

async function avttApplyMovementEffect(
  cmd
) {
  const {
    selectedToken,
    characterId,
    pcData
  } =
    avttGetSelectedPcContext();

  const movementTypes = {
    walking: {
      id: 1,
      name: "Walking"
    },

    burrowing: {
      id: 2,
      name: "Burrowing"
    },

    climbing: {
      id: 3,
      name: "Climbing"
    },

    flying: {
      id: 4,
      name: "Flying"
    },

    swimming: {
      id: 5,
      name: "Swimming"
    }
  };

  const movementTypeKey =
    Object.hasOwn(
      movementTypes,
      String(
        cmd.movementType || ""
      )
    )
      ? String(cmd.movementType)
      : "walking";

  const movementType =
    movementTypes[
      movementTypeKey
    ];

  const currentMovementSpeed =
    Number(
      pcData?.speeds?.find(
        speed =>
          String(
            speed?.name || ""
          ).toLowerCase() ===
          movementTypeKey
      )?.distance ??
      (
        movementTypeKey ===
          "walking"
          ? (
              selectedToken.options
                ?.speed ??
              selectedToken.options
                ?.speeds?.walk ??
              selectedToken.options
                ?.speeds?.walking
            )
          : selectedToken.options
              ?.speeds?.[
                movementTypeKey
              ]
      ) ??
      0
    );

  const operation =
    String(
      cmd.operation || "set"
    );

  let distance =
    avttApplyNumericOperation({
      currentValue:
        currentMovementSpeed,

      operation,

      requestedValue:
        cmd.value,

      label:
        `${movementType.name} Speed`
    });

  distance =
    Math.max(
      0,
      Math.round(distance)
    );

  const payload = {
    characterId,

    movementId:
      movementType.id,

    distance,

    source:
      String(
        cmd.effectName || ""
      ) || null
  };

  const result =
    await avttDdbCharacterRequest({
      url:
        "https://character-service.dndbeyond.com/character/v5/custom/movement",

      method:
        "PUT",

      payload
    });

  console.log(
    "applyPcStatEffect: direct D&D Beyond Movement Speed update succeeded",
    {
      character:
        selectedToken.options?.name,

      characterId,

      movementType:
        movementType.name,

      movementId:
        movementType.id,

      operation,

      currentMovementSpeed,

      requestedValue:
        Number(cmd.value),

      distance,

      source:
        payload.source,

      status:
        result.status,

      response:
        result.responseText.slice(
          0,
          500
        )
    }
  );

  avttRefreshDdbCharacter(
    characterId
  );
}

async function avttApplyMaxHpEffect(
  cmd
) {
  const {
    selectedToken,
    characterId,
    pcData
  } =
    avttGetSelectedPcContext();

  const currentMaxHp =
    Number(
      pcData?.hitPointInfo
        ?.maximum ??
      selectedToken.options
        ?.hitPointInfo?.maximum ??
      selectedToken.options
        ?.max_hp ??
      0
    );

  const operation =
    String(
      cmd.operation || "set"
    );

  let overrideHitPoints =
    avttApplyNumericOperation({
      currentValue:
        currentMaxHp,

      operation,

      requestedValue:
        cmd.value,

      label:
        "Max HP"
    });

  overrideHitPoints =
    Math.max(
      1,
      Math.round(
        overrideHitPoints
      )
    );

  const payload = {
    characterId,

    overrideHitPoints
  };

  const result =
    await avttDdbCharacterRequest({
      url:
        "https://character-service.dndbeyond.com/character/v5/life/hp/override",

      method:
        "PUT",

      payload
    });

  console.log(
    "applyPcStatEffect: direct D&D Beyond Max HP update succeeded",
    {
      character:
        selectedToken.options?.name,

      characterId,

      operation,

      currentMaxHp,

      requestedValue:
        Number(cmd.value),

      overrideHitPoints,

      status:
        result.status,

      response:
        result.responseText.slice(
          0,
          500
        )
    }
  );

  avttRefreshDdbCharacter(
    characterId
  );
}

async function avttApplyAbilityScoreEffect(
  cmd
) {
  const {
    selectedToken,
    characterId,
    pcData
  } =
    avttGetSelectedPcContext();

  const abilityDefinitions = {
    STR: {
      statId: 1,
      name: "Strength"
    },

    DEX: {
      statId: 2,
      name: "Dexterity"
    },

    CON: {
      statId: 3,
      name: "Constitution"
    },

    INT: {
      statId: 4,
      name: "Intelligence"
    },

    WIS: {
      statId: 5,
      name: "Wisdom"
    },

    CHA: {
      statId: 6,
      name: "Charisma"
    }
  };

  const stat =
    String(cmd.stat || "")
      .toUpperCase();

  const ability =
    abilityDefinitions[stat];

  if (!ability) {
    throw new Error(
      `Unsupported ability: ${cmd.stat}`
    );
  }

  const currentAbility =
    (pcData?.abilities || [])
      .find(entry => {
        const name =
          String(
            entry?.name || ""
          ).toLowerCase();

        const abbreviation =
          String(
            entry?.abbreviation ||
            entry?.shortName ||
            ""
          ).toUpperCase();

        return (
          name ===
            ability.name.toLowerCase() ||
          name ===
            stat.toLowerCase() ||
          abbreviation === stat
        );
      });

  const currentScore =
    Number(
      currentAbility?.score ??
      currentAbility?.value ??
      currentAbility?.totalScore ??
      10
    );

  const operation =
    String(
      cmd.operation || "set"
    );

  let overrideScore =
    avttApplyNumericOperation({
      currentValue:
        currentScore,

      operation,

      requestedValue:
        cmd.value,

      label:
        `${ability.name} Score`
    });

  overrideScore =
    Math.max(
      1,
      Math.round(
        overrideScore
      )
    );

  const payload = {
    characterId,

    statId:
      ability.statId,

    // D&D Beyond type 3 is Override Score.
    type:
      3,

    value:
      overrideScore
  };

  const result =
    await avttDdbCharacterRequest({
      url:
        "https://character-service.dndbeyond.com/character/v5/character/ability-score",

      method:
        "PUT",

      payload
    });

  console.log(
    "applyPcStatEffect: direct D&D Beyond Ability Score update succeeded",
    {
      character:
        selectedToken.options?.name,

      characterId,

      ability:
        ability.name,

      stat,

      statId:
        ability.statId,

      operation,

      currentScore,

      requestedValue:
        Number(cmd.value),

      overrideScore,

      status:
        result.status,

      response:
        result.responseText.slice(
          0,
          500
        )
    }
  );

  avttRefreshDdbCharacter(
    characterId
  );
}

async function avttClearArmorClassEffects(
  characterId
) {
  const acTypeIds = [
    1, // Override AC
    2, // Additional Magic Bonus
    3, // Additional Misc Bonus
    4  // Override Base Armor + DEX
  ];

  for (const typeId of acTypeIds) {
    await avttDdbCharacterRequest({
      url:
        "https://character-service.dndbeyond.com/character/v5/custom/value",

      method:
        "PUT",

      payload: {
        characterId,
        typeId,
        value:
          null,
        notes:
          "",
        valueId:
          null,
        valueTypeId:
          null,
        contextId:
          null,
        contextTypeId:
          null,
        partyId:
          null
      }
    });
  }
}

async function avttClearMovementEffects(
  characterId
) {
  const movementIds = [
    1, // Walking
    2, // Burrowing
    3, // Climbing
    4, // Flying
    5  // Swimming
  ];

  for (
    const movementId
    of movementIds
  ) {
    await avttDdbCharacterRequest({
      url:
        "https://character-service.dndbeyond.com/character/v5/custom/movement",

      method:
        "PUT",

      payload: {
        characterId,
        movementId,
        distance:
          null,
        source:
          ""
      }
    });
  }
}

async function avttClearMaxHpEffect(
  characterId
) {
  await avttDdbCharacterRequest({
    url:
      "https://character-service.dndbeyond.com/character/v5/life/hp/override",

    method:
      "PUT",

    payload: {
      characterId,
      overrideHitPoints:
        null
    }
  });
}

async function avttClearAbilityEffects(
  characterId,
  stat
) {
  const statIds = {
    STR: 1,
    DEX: 2,
    CON: 3,
    INT: 4,
    WIS: 5,
    CHA: 6
  };

  const statId =
    statIds[
      String(stat || "")
        .toUpperCase()
    ];

  if (!statId) {
    throw new Error(
      `Unsupported ability: ${stat}`
    );
  }

  await avttDdbCharacterRequest({
    url:
      "https://character-service.dndbeyond.com/character/v5/character/ability-score",

    method:
      "PUT",

    payload: {
      characterId,
      statId,

      // D&D Beyond type 3 is Override Score.
      type:
        3,

      value:
        null
    }
  });
}

const AVTT_PC_STAT_CLEAR_HANDLERS = {
  armorClass:
    avttClearArmorClassEffects,

  speed:
    avttClearMovementEffects,

  maxHp:
    avttClearMaxHpEffect,

  STR:
    avttClearAbilityEffects,

  DEX:
    avttClearAbilityEffects,

  CON:
    avttClearAbilityEffects,

  INT:
    avttClearAbilityEffects,

  WIS:
    avttClearAbilityEffects,

  CHA:
    avttClearAbilityEffects
};

async function avttClearPcStatEffects(
  cmd
) {
  const {
    selectedToken,
    characterId
  } =
    avttGetSelectedPcContext();

  const aliases = {
    ac:
      "armorClass",

    armorclass:
      "armorClass",

    speed:
      "speed",

    movement:
      "speed",

    maxhp:
      "maxHp",

    maximumhp:
      "maxHp",

    str:
      "STR",

    strength:
      "STR",

    dex:
      "DEX",

    dexterity:
      "DEX",

    con:
      "CON",

    constitution:
      "CON",

    int:
      "INT",

    intelligence:
      "INT",

    wis:
      "WIS",

    wisdom:
      "WIS",

    cha:
      "CHA",

    charisma:
      "CHA"
  };

  const rawStat =
    String(cmd.stat || "")
      .trim();

  const stat =
    aliases[
      rawStat.toLowerCase()
    ] || rawStat;

  const scope =
    cmd.scope === "all"
      ? "all"
      : "stat";

  const clearedStats = [];

  if (scope === "all") {
    const statOrder = [
      "armorClass",
      "speed",
      "maxHp",
      "STR",
      "DEX",
      "CON",
      "INT",
      "WIS",
      "CHA"
    ];

    for (
      const statName
      of statOrder
    ) {
      const handler =
        AVTT_PC_STAT_CLEAR_HANDLERS[
          statName
        ];

      await handler(
        characterId,
        statName
      );

      clearedStats.push(
        statName
      );
    }
  } else {
    const handler =
      AVTT_PC_STAT_CLEAR_HANDLERS[
        stat
      ];

    if (!handler) {
      throw new Error(
        `Unsupported stat for clearing: ${stat}`
      );
    }

    await handler(
      characterId,
      stat
    );

    clearedStats.push(
      stat
    );
  }

  /*
   * Remove any legacy token-local effects left over from
   * the earlier implementation.
   */
  delete selectedToken
    .options
    .avttPcEffects;

  selectedToken
    .place_sync_persist();

  console.log(
    "clearPcStatEffects: direct D&D Beyond clear succeeded",
    {
      character:
        selectedToken.options?.name,

      characterId,
      scope,
      requestedStat:
        scope === "all"
          ? null
          : stat,

      clearedStats
    }
  );

  avttRefreshDdbCharacter(
    characterId
  );
}

const AVTT_PC_STAT_EFFECT_HANDLERS = {
  armorClass:
    avttApplyArmorClassEffect,

  speed:
    avttApplyMovementEffect,

  maxHp:
    avttApplyMaxHpEffect,

  STR:
    avttApplyAbilityScoreEffect,

  DEX:
    avttApplyAbilityScoreEffect,

  CON:
    avttApplyAbilityScoreEffect,

  INT:
    avttApplyAbilityScoreEffect,

  WIS:
    avttApplyAbilityScoreEffect,

  CHA:
    avttApplyAbilityScoreEffect
};

async function avttDispatchPcStatEffect(
  cmd
) {
  const stat =
    String(cmd.stat || "");

  const handler =
    AVTT_PC_STAT_EFFECT_HANDLERS[
      stat
    ];

  if (!handler) {
    return false;
  }

  await handler(cmd);

  return true;
}

function avttEnsurePromptStyles() {
  if (
    document.getElementById(
      "avtt-prompt-styles"
    )
  ) {
    return;
  }

  const style =
    document.createElement("style");

  style.id =
    "avtt-prompt-styles";

  style.textContent = `
    #avtt-prompt-overlay {
      position: fixed;
      inset: 0;
      z-index: 2147483647;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      box-sizing: border-box;
      background: rgba(0, 0, 0, 0.68);
      backdrop-filter: blur(2px);
    }

    .avtt-prompt-modal {
      width: min(360px, 100%);
      padding: 24px;
      box-sizing: border-box;
      border: 1px solid rgba(255, 255, 255, 0.14);
      border-radius: 12px;
      background: #202225;
      color: #f4f4f4;
      box-shadow:
        0 18px 50px rgba(0, 0, 0, 0.55);
      font-family:
        Arial,
        sans-serif;
    }

    .avtt-prompt-title {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
      line-height: 1.3;
    }

    .avtt-prompt-label {
      display: block;
      margin: 18px 0 7px;
      color: #d7d7d7;
      font-size: 14px;
      line-height: 1.4;
    }

    .avtt-prompt-input {
      display: block;
      width: 100%;
      height: 42px;
      padding: 8px 11px;
      box-sizing: border-box;
      border: 1px solid #555a61;
      border-radius: 7px;
      outline: none;
      background: #151719;
      color: #ffffff;
      font: inherit;
      font-size: 17px;
    }

    .avtt-prompt-input:focus {
      border-color: #58a6ff;
      box-shadow:
        0 0 0 3px rgba(88, 166, 255, 0.22);
    }

    .avtt-prompt-input::placeholder {
      color: #7e848b;
    }

    .avtt-prompt-fields {
      display: grid;
      gap: 14px;
      margin-top: 18px;
    }

    .avtt-prompt-field {
      display: grid;
      gap: 7px;
    }

    .avtt-prompt-field-label {
      color: #d7d7d7;
      font-size: 14px;
      line-height: 1.4;
    }

    .avtt-prompt-select {
      display: block;
      width: 100%;
      height: 42px;
      padding: 8px 11px;
      box-sizing: border-box;
      border: 1px solid #555a61;
      border-radius: 7px;
      outline: none;
      background: #151719;
      color: #ffffff;
      font: inherit;
      font-size: 15px;
    }

    .avtt-prompt-select:focus {
      border-color: #58a6ff;
      box-shadow:
        0 0 0 3px rgba(88, 166, 255, 0.22);
    }

    .avtt-prompt-error {
      min-height: 18px;
      margin-top: 7px;
      color: #ff9696;
      font-size: 13px;
      line-height: 18px;
    }

    .avtt-prompt-buttons {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      margin-top: 18px;
    }

    .avtt-prompt-button {
      min-width: 88px;
      padding: 9px 15px;
      border: 1px solid transparent;
      border-radius: 7px;
      cursor: pointer;
      font-family: inherit;
      font-size: 14px;
      font-weight: 700;
    }

    .avtt-prompt-button:hover {
      filter: brightness(1.08);
    }

    .avtt-prompt-button:active {
      transform: translateY(1px);
    }

    .avtt-prompt-button-cancel {
      border-color: #555a61;
      background: #30343a;
      color: #f1f1f1;
    }

    .avtt-prompt-button-ok {
      background: #2f81f7;
      color: #ffffff;
    }

    .avtt-roll-mode-buttons {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 10px;
      margin-top: 18px;
    }

    .avtt-prompt-button-normal {
      background: #2f81f7;
      border-color: #388bfd;
      color: #ffffff;
    }

    .avtt-prompt-button-advantage {
      background: #238636;
      border-color: #2ea043;
      color: #ffffff;
    }

    .avtt-prompt-button-disadvantage {
      background: #da3633;
      border-color: #f85149;
      color: #ffffff;
    }

    .avtt-roll-mode-cancel {
      width: 100%;
      margin-top: 10px;
    }

    .avtt-choice-list,
    .avtt-check-list {
      display: grid;
      gap: 6px;
      margin-top: 16px;
      max-height: min(60vh, 460px);
      overflow-y: auto;
    }

    .avtt-choice-button {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      padding: 10px 12px;
      border: 1px solid #3a3f46;
      border-radius: 7px;
      background: #2a2d31;
      color: #f4f4f4;
      font: inherit;
      font-size: 15px;
      text-align: left;
      cursor: pointer;
    }

    .avtt-choice-button:hover,
    .avtt-choice-button:focus {
      outline: none;
      border-color: #58a6ff;
      background: #30353b;
    }

    .avtt-choice-current {
      border-color: #2f81f7;
    }

    .avtt-choice-key {
      min-width: 14px;
      color: #7e848b;
      font-size: 12px;
    }

    .avtt-choice-label {
      flex: 1;
    }

    .avtt-choice-now {
      color: #58a6ff;
      font-size: 12px;
    }

    .avtt-choice-cancel {
      width: 100%;
      margin-top: 12px;
    }

    .avtt-check-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 10px;
      border-radius: 7px;
      background: #2a2d31;
      cursor: pointer;
      font-size: 15px;
    }

    .avtt-check-all {
      margin-top: 16px;
      background: transparent;
      color: #d7d7d7;
      font-size: 14px;
    }

    .avtt-check-row input {
      width: 16px;
      height: 16px;
      margin: 0;
    }

    .avtt-check-swatch {
      width: 12px;
      height: 12px;
      border-radius: 3px;
      flex: none;
    }

    .avtt-check-label {
      flex: 1;
    }

    .avtt-check-extra {
      color: #9aa0a6;
      font-size: 12px;
    }

    .avtt-prompt-modal-wide {
      width: min(1180px, 100%);
      padding: 18px 22px;
    }

    .avtt-cond-groups {
      gap: 3px;
      max-height: calc(100vh - 250px);
    }

    .avtt-cond-groups > .avtt-cond-grid:first-child {
      margin-top: 4px;
    }

    .avtt-cond-group-title {
      margin: 6px 0 1px;
      color: #9aa0a6;
      font-size: 14px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }

    .avtt-cond-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 3px 4px;
    }

    .avtt-cond-grid .avtt-check-row {
      padding: 4px 9px;
      font-size: 16px;
    }

    .avtt-cond-grid .avtt-check-row input {
      width: 18px;
      height: 18px;
    }

    .avtt-cond-grid .avtt-check-extra {
      font-size: 14px;
    }

    .avtt-cond-icon {
      display: inline-flex;
      flex: none;
      width: 26px;
      height: 26px;
    }

    .avtt-cond-icon img {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }

    .avtt-cond-fields {
      display: grid;
      grid-template-columns: 1fr 1fr auto;
      align-items: end;
      gap: 10px 16px;
      margin-top: 14px;
    }

    .avtt-cond-fields .avtt-cond-auto {
      padding-bottom: 10px;
    }

    .avtt-cond-hint {
      margin-top: 6px;
      color: #9aa0a6;
      font-size: 13px;
    }

    .avtt-marker-swatch {
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
      border: 1px solid rgba(255, 255, 255, 0.35);
      border-radius: 5px;
      font-size: 15px;
      line-height: 1;
      overflow: hidden;
    }

    .avtt-cond-auto {
      background: transparent;
      padding: 4px 0;
      font-size: 14px;
    }
  `;

  (
    document.head ||
    document.documentElement
  ).appendChild(style);
}

async function avttShowRollModePrompt(
  options = {}
) {
  console.log(
    "avttShowRollModePrompt()",
    options
  );

  avttEnsurePromptStyles();

  const existingOverlay =
    document.getElementById(
      "avtt-prompt-overlay"
    );

  existingOverlay?.remove();

  const overlay =
    document.createElement("div");

  overlay.id =
    "avtt-prompt-overlay";

  const modal =
    document.createElement("div");

  modal.className =
    "avtt-prompt-modal";

  const title =
    document.createElement("div");

  title.className =
    "avtt-prompt-title";

  title.textContent =
    String(
      options.title ||
      "Choose Roll Mode"
    );

  modal.appendChild(title);

  if (options.label) {
    const label =
      document.createElement("div");

    label.className =
      "avtt-prompt-label";

    label.textContent =
      String(options.label);

    modal.appendChild(label);
  }

  const choiceRow =
    document.createElement("div");

  choiceRow.className =
    "avtt-roll-mode-buttons";

  const normalButton =
    document.createElement("button");

  normalButton.type =
    "button";

  normalButton.className =
    "avtt-prompt-button " +
    "avtt-prompt-button-normal";

  normalButton.textContent =
    "Roll Normal";

  const advantageButton =
    document.createElement("button");

  advantageButton.type =
    "button";

  advantageButton.className =
    "avtt-prompt-button " +
    "avtt-prompt-button-advantage";

  advantageButton.textContent =
    "Roll with ADV";

  const disadvantageButton =
    document.createElement("button");

  disadvantageButton.type =
    "button";

  disadvantageButton.className =
    "avtt-prompt-button " +
    "avtt-prompt-button-disadvantage";

  disadvantageButton.textContent =
    "Roll with DIS";

  choiceRow.append(
    normalButton,
    advantageButton,
    disadvantageButton
  );

  modal.appendChild(choiceRow);

  const cancelButton =
    document.createElement("button");

  cancelButton.type =
    "button";

  cancelButton.className =
    "avtt-prompt-button " +
    "avtt-prompt-button-cancel " +
    "avtt-roll-mode-cancel";

  cancelButton.textContent =
    "Cancel";

  modal.appendChild(cancelButton);

  overlay.appendChild(modal);

  document.body.appendChild(
    overlay
  );

  requestAnimationFrame(() => {
    normalButton.focus();
  });

  return new Promise(resolve => {
    let finished = false;

    const finish = value => {
      if (finished) {
        return;
      }

      finished = true;

      document.removeEventListener(
        "keydown",
        handleKeydown
      );

      overlay.remove();

      resolve(value);
    };

    const handleKeydown = event => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish(null);
      }
    };

    normalButton.addEventListener(
      "click",
      () => {
        finish("normal");
      }
    );

    advantageButton.addEventListener(
      "click",
      () => {
        finish("advantage");
      }
    );

    disadvantageButton.addEventListener(
      "click",
      () => {
        finish("disadvantage");
      }
    );

    cancelButton.addEventListener(
      "click",
      () => {
        finish(null);
      }
    );

    overlay.addEventListener(
      "click",
      event => {
        if (event.target === overlay) {
          finish(null);
        }
      }
    );

    document.addEventListener(
      "keydown",
      handleKeydown
    );
  });
}


async function avttShowPrompt(options = {}) {
  console.log("avttShowPrompt()", options);

  avttEnsurePromptStyles();

  const existingOverlay =
    document.getElementById(
      "avtt-prompt-overlay"
    );

  existingOverlay?.remove();

  const overlay =
    document.createElement("div");

  overlay.id =
    "avtt-prompt-overlay";

  const modal =
    document.createElement("div");

  modal.className =
    "avtt-prompt-modal";

  const title =
    document.createElement("div");

  title.className =
    "avtt-prompt-title";

  title.textContent =
    String(
      options.title ||
      "AVTT Prompt"
    );

  modal.appendChild(title);

  if (options.label) {
    const label =
      document.createElement("label");

    label.className =
      "avtt-prompt-label";

    label.textContent =
      String(options.label);

    modal.appendChild(label);
  }

  if (options.requiresValue === false) {
    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    const autoCloseMs =
      Number.isFinite(
        Number(options.autoCloseMs)
      )
        ? Math.max(
            0,
            Number(options.autoCloseMs)
          )
        : 2000;

    return new Promise(resolve => {
      let finished = false;
      let timerId = null;

      const finish = () => {
        if (finished) {
          return;
        }

        finished = true;

        if (timerId !== null) {
          window.clearTimeout(timerId);
        }

        document.removeEventListener(
          "keydown",
          handleKeydown
        );

        overlay.remove();
        resolve(null);
      };

      const handleKeydown = event => {
        if (event.key === "Escape") {
          event.preventDefault();
          finish();
        }
      };

      overlay.addEventListener(
        "click",
        event => {
          if (event.target === overlay) {
            finish();
          }
        }
      );

      document.addEventListener(
        "keydown",
        handleKeydown
      );

      timerId =
        window.setTimeout(
          finish,
          autoCloseMs
        );
    });
  }

  const promptFields =
    Array.isArray(options.fields)
      ? options.fields.filter(
          field =>
            field &&
            typeof field === "object" &&
            String(field.key || "").trim()
        )
      : [];

  if (promptFields.length > 0) {
    const fieldsContainer =
      document.createElement("div");

    fieldsContainer.className =
      "avtt-prompt-fields";

    const fieldControls =
      new Map();

    promptFields.forEach(field => {
      const key =
        String(field.key).trim();

      const fieldRow =
        document.createElement("div");

      fieldRow.className =
        "avtt-prompt-field";

      const fieldLabel =
        document.createElement("label");

      fieldLabel.className =
        "avtt-prompt-field-label";

      fieldLabel.textContent =
        String(
          field.label ||
          key
        );

      let control;

      if (field.type === "select") {
        control =
          document.createElement("select");

        control.className =
          "avtt-prompt-select";

        const choices =
          Array.isArray(field.options)
            ? field.options
            : [];

        choices.forEach(choice => {
          const option =
            document.createElement("option");

          if (
            choice &&
            typeof choice === "object"
          ) {
            option.value =
              String(
                choice.value ?? ""
              );

            option.textContent =
              String(
                choice.label ??
                choice.value ??
                ""
              );
          } else {
            option.value =
              String(choice);

            option.textContent =
              String(choice);
          }

          control.appendChild(option);
        });

        control.value =
          String(
            field.defaultValue ??
            field.value ??
            ""
          );
      } else {
        control =
          document.createElement("input");

        control.className =
          "avtt-prompt-input";

        control.type =
          field.type === "text"
            ? "text"
            : "number";

        control.placeholder =
          String(
            field.placeholder ??
            ""
          );

        control.value =
          String(
            field.defaultValue ??
            field.value ??
            ""
          );

        if (field.min !== undefined) {
          control.min =
            String(field.min);
        }

        if (field.max !== undefined) {
          control.max =
            String(field.max);
        }

        if (field.step !== undefined) {
          control.step =
            String(field.step);
        }
      }

      fieldRow.append(
        fieldLabel,
        control
      );

      fieldsContainer.appendChild(
        fieldRow
      );

      fieldControls.set(
        key,
        {
          field,
          control
        }
      );
    });

    modal.appendChild(fieldsContainer);

    const errorMessage =
      document.createElement("div");

    errorMessage.className =
      "avtt-prompt-error";

    modal.appendChild(errorMessage);

    const buttonRow =
      document.createElement("div");

    buttonRow.className =
      "avtt-prompt-buttons";

    const cancelButton =
      document.createElement("button");

    cancelButton.type = "button";

    cancelButton.className =
      "avtt-prompt-button " +
      "avtt-prompt-button-cancel";

    cancelButton.textContent =
      String(
        options.cancelText ||
        "Cancel"
      );

    const okButton =
      document.createElement("button");

    okButton.type = "button";

    okButton.className =
      "avtt-prompt-button " +
      "avtt-prompt-button-ok";

    okButton.textContent =
      String(
        options.okText ||
        "OK"
      );

    buttonRow.append(
      cancelButton,
      okButton
    );

    modal.appendChild(buttonRow);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    const firstControl =
      fieldControls.values()
        .next()
        .value
        ?.control;

    requestAnimationFrame(() => {
      firstControl?.focus();

      if (
        firstControl instanceof
        HTMLInputElement
      ) {
        firstControl.select();
      }
    });

    return new Promise(resolve => {
      let finished = false;

      const finish = value => {
        if (finished) {
          return;
        }

        finished = true;

        document.removeEventListener(
          "keydown",
          handleKeydown
        );

        overlay.remove();
        resolve(value);
      };

      const submit = () => {
        const result = {};

        for (
          const [
            key,
            {
              field,
              control
            }
          ] of fieldControls
        ) {
          const rawValue =
            String(control.value ?? "")
              .trim();

          if (
            field.required !== false &&
            rawValue === ""
          ) {
            errorMessage.textContent =
              `${field.label || key} is required.`;

            control.focus();
            return;
          }

          if (
            field.type === "number" ||
            (
              field.type !== "select" &&
              field.type !== "text"
            )
          ) {
            const value =
              Number(rawValue);

            if (!Number.isFinite(value)) {
              errorMessage.textContent =
                `${field.label || key} must be a valid number.`;

              control.focus();

              if (
                control instanceof
                HTMLInputElement
              ) {
                control.select();
              }

              return;
            }

            if (
              field.min !== undefined &&
              value < Number(field.min)
            ) {
              errorMessage.textContent =
                `${field.label || key} must be at least ${field.min}.`;

              control.focus();
              return;
            }

            if (
              field.max !== undefined &&
              value > Number(field.max)
            ) {
              errorMessage.textContent =
                `${field.label || key} must be no more than ${field.max}.`;

              control.focus();
              return;
            }

            result[key] = value;
          } else {
            result[key] = rawValue;
          }
        }

        finish(result);
      };

      const cancel = () => {
        finish(null);
      };

      const handleKeydown = event => {
        if (event.key === "Enter") {
          event.preventDefault();
          submit();
        }

        if (event.key === "Escape") {
          event.preventDefault();
          cancel();
        }
      };

      fieldControls.forEach(
        ({ control }) => {
          control.addEventListener(
            "input",
            () => {
              errorMessage.textContent = "";
            }
          );

          control.addEventListener(
            "change",
            () => {
              errorMessage.textContent = "";
            }
          );
        }
      );

      okButton.onclick = submit;
      cancelButton.onclick = cancel;

      overlay.addEventListener(
        "click",
        event => {
          if (event.target === overlay) {
            cancel();
          }
        }
      );

      document.addEventListener(
        "keydown",
        handleKeydown
      );
    });
  }

  const input =
    document.createElement("input");

  input.className =
    "avtt-prompt-input";

  input.type = "number";

  input.placeholder =
    String(
      options.placeholder ??
      ""
    );

  input.value =
    String(
      options.defaultValue ??
      options.value ??
      ""
    );

  if (options.min !== undefined) {
    input.min =
      String(options.min);
  }

  if (options.max !== undefined) {
    input.max =
      String(options.max);
  }

  modal.appendChild(input);

  const errorMessage =
    document.createElement("div");

  errorMessage.className =
    "avtt-prompt-error";

  modal.appendChild(errorMessage);

  const buttonRow =
    document.createElement("div");

  buttonRow.className =
    "avtt-prompt-buttons";

  const cancelButton =
    document.createElement("button");

  cancelButton.type = "button";

  cancelButton.className =
    "avtt-prompt-button " +
    "avtt-prompt-button-cancel";

  cancelButton.textContent =
    String(
      options.cancelText ||
      "Cancel"
    );

  const okButton =
    document.createElement("button");

  okButton.type = "button";

  okButton.className =
    "avtt-prompt-button " +
    "avtt-prompt-button-ok";

  okButton.textContent =
    String(
      options.okText ||
      "OK"
    );

  buttonRow.append(
    cancelButton,
    okButton
  );

  modal.appendChild(buttonRow);
  overlay.appendChild(modal);
  document.body.appendChild(overlay);

  requestAnimationFrame(() => {
    input.focus();
    input.select();
  });

  return new Promise(resolve => {
    let finished = false;

    const finish = value => {
      if (finished) {
        return;
      }

      finished = true;

      document.removeEventListener(
        "keydown",
        handleKeydown
      );

      overlay.remove();
      resolve(value);
    };

    const submit = () => {
      const rawValue =
        input.value.trim();

      if (rawValue === "") {
        errorMessage.textContent =
          "Enter a number.";

        input.focus();
        return;
      }

      const value =
        Number(rawValue);

      if (!Number.isFinite(value)) {
        errorMessage.textContent =
          "Enter a valid number.";

        input.focus();
        input.select();
        return;
      }

      if (
        options.min !== undefined &&
        value < Number(options.min)
      ) {
        errorMessage.textContent =
          `Value must be at least ${options.min}.`;

        input.focus();
        input.select();
        return;
      }

      if (
        options.max !== undefined &&
        value > Number(options.max)
      ) {
        errorMessage.textContent =
          `Value must be no more than ${options.max}.`;

        input.focus();
        input.select();
        return;
      }

      finish(value);
    };

    const cancel = () => {
      finish(null);
    };

    const handleKeydown = event => {
      if (event.key === "Enter") {
        event.preventDefault();
        submit();
      }

      if (event.key === "Escape") {
        event.preventDefault();
        cancel();
      }
    };

    input.addEventListener(
      "input",
      () => {
        errorMessage.textContent = "";
      }
    );

    okButton.onclick = submit;
    cancelButton.onclick = cancel;

    overlay.addEventListener(
      "click",
      event => {
        if (event.target === overlay) {
          cancel();
        }
      }
    );

    document.addEventListener(
      "keydown",
      handleKeydown
    );
  });
}

async function avttPersistPcHp({
  token,
  hp,
  tempHp
}) {
  const characterId =
    Number(
      token.options?.characterId
    );

  if (
    !Number.isFinite(characterId) ||
    characterId <= 0
  ) {
    throw new Error(
      "The selected PC has no valid character ID"
    );
  }

  const maxHp =
    Number(token.maxHp || 0);

  const removedHitPoints =
    Math.max(
      0,
      Math.round(
        maxHp - hp
      )
    );

  const temporaryHitPoints =
    Math.max(
      0,
      Math.round(tempHp)
    );

  const result =
    await avttDdbCharacterRequest({
      url:
        "https://character-service.dndbeyond.com/character/v5/life/hp/damage-taken",

      method:
        "PUT",

      payload: {
        characterId,
        removedHitPoints,
        temporaryHitPoints
      }
    });

  token.hp =
    hp;

  token.tempHp =
    temporaryHitPoints;

  token.place_sync_persist();

  console.log(
    "modifySelectedTokenHp: direct D&D Beyond HP update succeeded",
    {
      character:
        token.options?.name,

      characterId,
      hp,
      maxHp,
      removedHitPoints,
      temporaryHitPoints,

      status:
        result.status,

      response:
        result.responseText.slice(
          0,
          500
        )
    }
  );

  avttRefreshDdbCharacter(
    characterId
  );
}

async function avttModifySelectedTokenHp(
  options = {}
) {
  const mode =
    String(options.mode || "");

  const allowedModes = new Set([
    "damage",
    "heal",
    "tempHp"
  ]);

  if (!allowedModes.has(mode)) {
    console.warn(
      "modifySelectedTokenHp: invalid mode",
      mode
    );

    return false;
  }

  let requestedAmount =
    options.amount;

  if (options.amountPrompt) {
    const promptedAmount =
      await avttShowPrompt({
        title:
          options.amountPrompt.title ??
          "Enter Amount",

        label:
          options.amountPrompt.label,

        placeholder:
          options.amountPrompt.placeholder,

        defaultValue:
          options.amountPrompt.defaultValue ??
          requestedAmount,

        min:
          options.amountPrompt.min,

        max:
          options.amountPrompt.max,

        okText:
          options.amountPrompt.okText,

        cancelText:
          options.amountPrompt.cancelText
      });

    if (promptedAmount === null) {
      console.log(
        "modifySelectedTokenHp: cancelled by user"
      );

      return false;
    }

    requestedAmount =
      promptedAmount;
  }

  const amount = Math.max(
    0,
    Number(requestedAmount || 0)
  );

  if (
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    console.warn(
      "modifySelectedTokenHp: invalid amount",
      requestedAmount
    );

    return false;
  }

  const selectedIds = [
    ...(CURRENTLY_SELECTED_TOKENS || [])
  ];

  if (!selectedIds.length) {
    console.warn(
      "modifySelectedTokenHp: no selected tokens"
    );

    return false;
  }

  for (const id of selectedIds) {
    const token =
      window.TOKEN_OBJECTS?.[id];

    if (!token) {
      continue;
    }

    const before = {
      hp:
        Number(token.hp || 0),

      tempHp:
        Number(token.tempHp || 0),

      maxHp:
        Number(token.maxHp || 0)
    };

    let nextHp =
      before.hp;

    let nextTempHp =
      before.tempHp;

    if (mode === "damage") {
      let remainingDamage =
        amount;

      if (before.tempHp > 0) {
        const absorbed =
          Math.min(
            before.tempHp,
            remainingDamage
          );

        nextTempHp =
          before.tempHp -
          absorbed;

        remainingDamage -=
          absorbed;
      }

      if (remainingDamage > 0) {
        nextHp =
          Math.max(
            0,
            before.hp -
            remainingDamage
          );
      }
    }

    if (mode === "heal") {
      nextHp =
        Math.min(
          before.maxHp,
          before.hp + amount
        );
    }

    if (mode === "tempHp") {
      nextTempHp =
        Math.max(
          before.tempHp,
          amount
        );
    }

    const isPc =
      token.options?.itemType ===
        "pc";

    if (isPc) {
      await avttPersistPcHp({
        token,
        hp:
          nextHp,
        tempHp:
          nextTempHp
      });
    } else {
      token.hp =
        nextHp;

      token.tempHp =
        nextTempHp;

      token.place_sync_persist();
    }

    console.log(
      "modifySelectedTokenHp:",
      {
        token:
          token.options?.name,

        mode,
        amount,
        persistence:
          isPc
            ? "dndBeyond"
            : "aboveVtt",

        before,

        after: {
          hp:
            nextHp,

          tempHp:
            nextTempHp,

          maxHp:
            before.maxHp
        }
      }
    );
  }

  return true;
}

window.addEventListener("message", async (event) => {
  if (event.data?.type !== "AVTT_BRIDGE_COMMAND") return;

  const cmd = event.data.command;
  console.log("AVTT injected command:", cmd);

  if (
    cmd.command ===
      "applyPcStatEffect"
  ) {
    window.__lastPcStatCommand =
      cmd;

    console.log(
      "PC STAT COMMAND SETTINGS",
      {
        stat:
          cmd.stat,

        abilityField:
          cmd.abilityField,

        operation:
          cmd.operation,

        value:
          cmd.value
      }
    );
  }

  if (cmd.command === "showImagePopup") {
    avttHandleShowImagePopupCommand(cmd);
  }

  if (cmd.command === "spawnTokenFromPath") {
    void (async () => {

      const tokenPath = String(
        cmd.tokenPath || ""
      ).trim();

      const count = Math.max(
        1,
        Math.min(
          50,
          Math.floor(
            Number(cmd.count || 1)
          )
        )
      );

      const requestedSize =
        Number(cmd.sizeOverride);

      const hasSizeOverride =
        Number.isFinite(requestedSize) &&
        requestedSize > 0;

      if (!tokenPath) {
        console.warn(
          "spawnTokenFromPath: missing token path"
        );
        return;
      }

      const listItem =
        window.find_sidebar_list_item_from_path?.(
          tokenPath
        );

      if (!listItem) {
        console.warn(
          "spawnTokenFromPath: token not found",
          tokenPath
        );
        return;
      }

      const center =
        window.center_of_view?.();

      if (!center) {
        console.warn(
          "spawnTokenFromPath: could not determine view center"
        );
        return;
      }

      const spacing = Math.max(
        70,
        Number(
          window.CURRENT_SCENE_DATA?.hppS ||
          window.CURRENT_SCENE_DATA?.hpps ||
          70
        )
      );

      const spawnedIds = [];

      for (let index = 0; index < count; index += 1) {
        const beforeIds = new Set(
          Object.keys(
            window.TOKEN_OBJECTS || {}
          )
        );

        let offsetX = 0;
        let offsetY = 0;

        if (count > 1) {
          const columnCount =
            Math.ceil(Math.sqrt(count));

          const rowCount =
            Math.ceil(count / columnCount);

          const column =
            index % columnCount;

          const row =
            Math.floor(index / columnCount);

          offsetX =
            (
              column -
              (columnCount - 1) / 2
            ) * spacing;

          offsetY =
            (
              row -
              (rowCount - 1) / 2
            ) * spacing;
        }

        const extraOptions = {};

        if (hasSizeOverride) {
          extraOptions.tokenSize =
            requestedSize;
        }

        await window.create_and_place_token?.(
          listItem,
          undefined,
          undefined,
          center.x + offsetX,
          center.y + offsetY,
          false,
          "",
          false,
          extraOptions
        );

        const newIds = Object.keys(
          window.TOKEN_OBJECTS || {}
        ).filter(
          id => !beforeIds.has(id)
        );

        spawnedIds.push(...newIds);
      }

      console.log(
        "spawnTokenFromPath:",
        {
          tokenPath,
          count,
          sizeOverride:
            hasSizeOverride
              ? requestedSize
              : null,
          spawnedIds
        }
      );
    })().catch(error => {
      console.error(
        "spawnTokenFromPath failed:",
        error
      );
    });

    return;
  }

const AVTT_AOE_SHAPES = [
  "circle",
  "square",
  "cone",
  "line"
];

const AVTT_AOE_STYLES = [
  "ACID",
  "BLUDGEONING",
  "COLD",
  "DARKNESS",
  "DEFAULT",
  "FIRE",
  "FORCE",
  "LIGHTNING",
  "NATURE",
  "NECROTIC",
  "PIERCING",
  "POISON",
  "PSYCHIC",
  "RADIANT",
  "SLASHING",
  "THUNDER",
  "WATER"
];

  if (cmd.command === "createAoe") {
    void (async () => {
      let shape =
        String(cmd.shape || "circle")
          .trim()
          .toLowerCase();

      let style =
        String(cmd.style || "DEFAULT")
          .trim()
          .toUpperCase();

      let requestedSize =
        Number(cmd.size);

      let size =
        Number.isFinite(requestedSize) &&
        requestedSize > 0
          ? requestedSize
          : 1;

      let requestedLineWidth =
        Number(cmd.lineWidth);

      let lineWidth =
        Number.isFinite(requestedLineWidth) &&
        requestedLineWidth > 0
          ? requestedLineWidth
          : 1;

      const name =
        String(cmd.name || "")
          .trim();

      const fields = [];

      if (
        cmd.promptForValue === true ||
        cmd.promptForShape === true
      ) {
        fields.push({
          key:
            "shape",

          label:
            "Shape",

          type:
            "select",

          options:
            AVTT_AOE_SHAPES.map(value => ({
              value,
              label:
                value.charAt(0).toUpperCase() +
                value.slice(1)
            })),

          defaultValue:
            AVTT_AOE_SHAPES.includes(shape)
              ? shape
              : "circle"
        });
      }

      if (
        cmd.promptForValue === true ||
        cmd.promptForStyle === true
      ) {
        fields.push({
          key:
            "style",

          label:
            "Style",

          type:
            "select",

          options:
            AVTT_AOE_STYLES,

          defaultValue:
            AVTT_AOE_STYLES.includes(style)
              ? style
              : "DEFAULT"
        });
      }

      if (
        cmd.promptForValue === true ||
        cmd.promptForSize === true
      ) {
        fields.push({
          key:
            "size",

          label:
            "Size (ft)",

          type:
            "number",

          min:
            1,

          step:
            1,

          defaultValue:
            size
        });
      }

      if (
        cmd.promptForValue === true ||
        cmd.promptForLineWidth === true
      ) {
        fields.push({
          key:
            "lineWidth",

          label:
            "Line Width (ft)",

          type:
            "number",

          min:
            1,

          step:
            1,

          defaultValue:
            lineWidth
        });
      }

      if (fields.length > 0) {
        const promptedValues =
          await avttShowPrompt({
            title:
              name ||
              "Create AOE",

            fields,

            okText:
              "Create",

            cancelText:
              "Cancel"
          });

        if (promptedValues === null) {
          console.log(
            "createAoe: cancelled by user"
          );

          return;
        }

        if (
          promptedValues.shape !== undefined
        ) {
          shape =
            String(promptedValues.shape)
              .trim()
              .toLowerCase();
        }

        if (
          promptedValues.style !== undefined
        ) {
          style =
            String(promptedValues.style)
              .trim()
              .toUpperCase();
        }

        if (
          promptedValues.size !== undefined
        ) {
          requestedSize =
            Number(promptedValues.size);

          size =
            Number.isFinite(requestedSize) &&
            requestedSize > 0
              ? requestedSize
              : size;
        }

        if (
          promptedValues.lineWidth !== undefined
        ) {
          requestedLineWidth =
            Number(
              promptedValues.lineWidth
            );

          lineWidth =
            Number.isFinite(
              requestedLineWidth
            ) &&
            requestedLineWidth > 0
              ? requestedLineWidth
              : lineWidth;
        }
      }

      if (!AVTT_AOE_SHAPES.includes(shape)) {
        console.warn(
          "createAoe: unsupported shape",
          shape
        );

        return;
      }

      // Style is not actually a fixed enum in AboveVTT — build_aoe_token_options
      // normalizes it into a lookup key against whatever custom AOE style
      // images the DM has configured in AboveVTT's own "Adjust AoE Styles"
      // window, and falls back to a plain/default-colored shape for anything
      // unrecognized rather than erroring. AVTT_AOE_STYLES is only the
      // curated preset list offered in the property inspector dropdown and
      // the live promptForStyle picker — it must not gate custom names typed
      // directly into a button's settings.
      if (!style) {
        style = "DEFAULT";
      }

      const aoeName =
        style.toLowerCase() === "darkness"
          ? ""
          : name;

      const feetPerSquare = 5;

      const sizeSquares =
        size / feetPerSquare;

      const lineWidthSquares =
        lineWidth / feetPerSquare;

      const options =
        window.build_aoe_token_options?.(
          style.toLowerCase(),
          shape,
          sizeSquares,
          aoeName,
          lineWidthSquares
        );

      if (!options) {
        console.warn(
          "createAoe: AboveVTT AOE builder unavailable"
        );

        return;
      }

      const tokenId =
        window.CURRENTLY_SELECTED_TOKENS?.[0];

      const token =
        window.TOKEN_OBJECTS?.[tokenId];

      const placement =
        token
          ? "selected"
          : "center";

      if (token) {
        window.place_aoe_token_at_token?.(
          options,
          token
        );
      } else {
        window.place_aoe_token_in_centre?.(
          options
        );
      }

      console.log(
        "createAoe:",
        {
          style,
          shape,
          sizeFeet:
            size,

          lineWidthFeet:
            lineWidth,

          sizeSquares,
          lineWidthSquares,
          name,
          placement
        }
      );
    })().catch(error => {
      console.error(
        "createAoe failed:",
        error
      );
    });

    return;
  }

  if (cmd.command === "modifySelectedTokenHp") {
    void avttModifySelectedTokenHp({
      mode:
        cmd.mode,

      amount:
        cmd.amount,

      amountPrompt:
        cmd.amountPrompt
    }).catch(error => {
      console.error(
        "modifySelectedTokenHp failed:",
        error
      );
    });

    return;
  }

  if (cmd.command === "selectToken") {
    selectTokenByName(cmd.tokenName);
    return;
  }

  if (cmd.command === "applyTokenImage") {
    applySelectedTokenImage(cmd.imageUrl);
    return;
  }

  if (cmd.command === "resetTokenImage") {
    resetSelectedTokenImage();
    return;
  }

  if (cmd.command === "setTokenHealthVisual") {
    setSelectedTokenHealthVisual(cmd.visual);
    return;
  }

  if (cmd.command === "setTokenStyle") {
    setSelectedTokenStyle(cmd.style);
    return;
  }

  if (cmd.command === "setSelectedTokenSize") {
    setSelectedTokenSize(cmd.size);
    return;
  }

  if (cmd.command === "sendTextToGamelog") {
    try {
      const title = cmd.title || "";
      const text = cmd.text || "";
      const headerStyle = cmd.headerStyle || "simple";

      const escapeHtml = (value) => String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;");

      const safeTitle = escapeHtml(title);
      const safeText = escapeHtml(text).replace(/\n/g, "<br>");

      const wrapStyle = "display:block;width:100%;text-align:left !important;";
      const titleStyle = "display:block;width:100%;text-align:left !important;font-weight:bold;font-size:16px;margin:0 0 6px 0;padding:0;";
      const bodyStyle = "display:block;width:100%;text-align:left !important;font-size:13px;line-height:1.35;margin:0;padding:0;";

      let html = "";

      if (headerStyle === "none" || !safeTitle) {
        html = `
          <div style="${wrapStyle}">
            <div style="${bodyStyle}">${safeText}</div>
          </div>
        `;
      } else if (headerStyle === "bar") {
        html = `
          <div style="${wrapStyle}">
            <div style="${titleStyle}background:#8b1e1e;color:white;padding:6px 8px;border-radius:6px 6px 0 0;">
              ${safeTitle}
            </div>
            <div style="${bodyStyle};padding-top:8px;">${safeText}</div>
          </div>
        `;
      } else if (headerStyle === "warning") {
        html = `
          <div style="${wrapStyle}">
            <div style="${titleStyle}background:#3b0f0f;color:#ffd0d0;padding:6px 8px;border-left:4px solid #d22;">
              ${safeTitle}
            </div>
            <div style="${bodyStyle};padding-top:8px;">${safeText}</div>
          </div>
        `;
      } else if (headerStyle === "readaloud") {
        html = `
          <div style="${wrapStyle}background:#f3ead6;color:#2a1a10;border:1px solid #b59b6a;border-radius:6px;padding:10px;">
            <div style="${titleStyle}border-bottom:1px solid #b59b6a;padding-bottom:4px;margin-bottom:8px;">
              ${safeTitle}
            </div>
            <div style="${bodyStyle}">${safeText}</div>
          </div>
        `;
      } else {
        html = `
          <div style="${wrapStyle}">
            <div style="${titleStyle}border-bottom:1px solid #999;padding-bottom:4px;margin-bottom:8px;">
              ${safeTitle}
            </div>
            <div style="${bodyStyle}">${safeText}</div>
          </div>
        `;
      }

      send_html_to_gamelog(html);

      console.log("sendTextToGamelog:", { title, text, headerStyle });
    } catch (err) {
      console.error("sendTextToGamelog error:", err);
    }

    return;
  }

  if (cmd.command === "openGameLogTab") {
    $("#switch_gamelog").trigger("click");
    return;
  }

  if (cmd.command === "openTokensTab") {
    $("#switch_tokens").trigger("click");
    return;
  }

  if (cmd.command === "openScenesTab") {
    $("#switch_scenes").trigger("click");
    return;
  }

  if (cmd.command === "openSoundsTab") {
    $("#switch_sounds").trigger("click");
    return;
  }

  if (cmd.command === "openJournalTab") {
    $("#switch_journal").trigger("click");
    return;
  }

  if (cmd.command === "openJournalNote") {
    const noteId = String(cmd.noteId || "").trim();

    if (!noteId) {
      console.warn("openJournalNote: missing noteId");
      return;
    }

    if (typeof window.JOURNAL?.display_note !== "function") {
      console.warn(
        "openJournalNote: JOURNAL.display_note is not available"
      );
      return;
    }

    console.log("openJournalNote: opening note", noteId);
    window.JOURNAL.display_note(noteId);
    return;
  }

  if (cmd.command === "openSettingsTab") {
    $("#switch_settings").trigger("click");
    return;
  }

  if (cmd.command === "zoomIn") {
    change_zoom(ZOOM * 1.1);
    return;
  }

  if (cmd.command === "zoomOut") {
    change_zoom(ZOOM / 1.1);
    return;
  }

  if (cmd.command === "toggleDaylight") {
    const sceneKey = Object.keys(window.ScenesHandler.scenes)
      .find(k => window.ScenesHandler.scenes[k]?.id === CURRENT_SCENE_DATA.id);

    edit_scene_vision_settings(sceneKey);

    setTimeout(() => {
      // Night is a fully see-through daylight color. AboveVTT saves it as
      // "rgba(0, 0, 0, 0)" now (older scenes may still say "transparent").
      const current = String(CURRENT_SCENE_DATA.daylight || "");
      const alpha = current.match(/rgba\([^)]*,\s*([\d.]+)\s*\)/);
      const isNight =
        current === "transparent" || (alpha && Number(alpha[1]) === 0);
      const newValue = isNight
        ? "rgba(255, 255, 255, 1)"
        : "rgba(0, 0, 0, 0)";

      // AboveVTT's Save reads the daylight from its color picker, not the
      // text box, so set the picker.
      const form = $("#edit_scene_form");
      const input = form.find('input[name="daylight"]');
      if (input.length && typeof input.spectrum === "function") {
        input.spectrum("set", newValue);
      }
      input.val(newValue);
      CURRENT_SCENE_DATA.daylight = newValue;

      form.find("button")
        .filter((_, b) => b.innerText.trim() === "Save")
        .first()
        .click();
    }, 500);

    return;
  }

  if (cmd.command === "toggleLight") {
    CURRENTLY_SELECTED_TOKENS.forEach(id => {
      const token = window.TOKEN_OBJECTS?.[id];
      if (!token) return;

      const light1 = token.options.light1 || {};
      const light2 = token.options.light2 || {};

      const isOn =
        Number(light1.feet || 0) > 0 ||
        Number(light2.feet || 0) > 0;

      token.options.animation = {
        ...(typeof token.options.animation === "object"
          ? token.options.animation
          : {})
      };

      if (isOn) {
        token.options.animation.previousLight1 = {
          ...light1
        };

        token.options.animation.previousLight2 = {
          ...light2
        };

        token.options.light1 = {
          ...light1,
          feet: "0"
        };

        token.options.light2 = {
          ...light2,
          feet: "0"
        };
      } else {
        const previousLight1 =
          token.options.animation.previousLight1;

        const previousLight2 =
          token.options.animation.previousLight2;

        token.options.light1 = previousLight1
          ? { ...previousLight1 }
          : {
              feet: "20",
              color: "rgba(255, 255, 255, 1)"
            };

        token.options.light2 = previousLight2
          ? { ...previousLight2 }
          : {
              feet: "20",
              color: "rgba(142, 142, 142, 1)"
            };
      }

      token.place_sync_persist();

      console.log("toggleLight:", {
        token: token.options?.name,
        light1: token.options.light1,
        light2: token.options.light2
      });
    });

    return;
  }

  if (cmd.command === "toggleLightPreset") {
    const preset = cmd.preset;

    if (!preset) {
      console.warn("toggleLightPreset: missing preset");
      return;
    }

    const normalize = value => ({
      feet: String(value?.feet ?? "0"),
      color: String(
        value?.color ??
        "rgba(142, 142, 142, 1)"
      )
    });

    const presetLight1 = normalize(preset.light1);
    const presetLight2 = normalize(preset.light2);

    const animationPreset = cmd.animationPreset || null;

    const customMask = String(
      cmd.customLightMask ||
      animationPreset?.mask ||
      ""
    ).trim();

    const customRotate =
      cmd.customLightRotate === true ||
      animationPreset?.rotate === true;

    const customRpmValue =
      cmd.customLightRpm ??
      animationPreset?.rpm;

    const customRpm =
      customRpmValue !== undefined &&
      customRpmValue !== null &&
      String(customRpmValue).trim() !== ""
        ? String(customRpmValue)
        : "";

    const animationName = customMask
      ? (
          animationPreset?.name ||
          cmd.animationName ||
          "Custom Light"
        )
      : "";

    CURRENTLY_SELECTED_TOKENS.forEach(id => {
      const token = window.TOKEN_OBJECTS?.[id];
      if (!token) return;

      const currentLight1 = normalize(token.options.light1);
      const currentLight2 = normalize(token.options.light2);
      const currentAnimation =
        typeof token.options.animation === "object"
          ? token.options.animation
          : {};

      const animationMatches = customMask
        ? (
            String(currentAnimation.light || "") ===
              String(animationName) &&
            String(currentAnimation.customLightMask || "") ===
              customMask &&
            currentAnimation.customLightRotate === customRotate &&
            String(currentAnimation.customLightRpm || "") ===
              customRpm
          )
        : (
            !currentAnimation.customLightMask &&
            !currentAnimation.light
          );

      const alreadyApplied =
        currentLight1.feet === presetLight1.feet &&
        currentLight1.color === presetLight1.color &&
        currentLight2.feet === presetLight2.feet &&
        currentLight2.color === presetLight2.color &&
        animationMatches;

      if (alreadyApplied) {
        token.options.animation = {
          ...(typeof token.options.animation === "object"
            ? token.options.animation
            : {}),
          previousLight1: { ...presetLight1 },
          previousLight2: { ...presetLight2 }
        };

        token.options.light1 = {
          ...presetLight1,
          feet: "0"
        };

        token.options.light2 = {
          ...presetLight2,
          feet: "0"
        };
      } else {
        token.options.light1 = { ...presetLight1 };
        token.options.light2 = { ...presetLight2 };

        token.options.animation = {
          ...(typeof token.options.animation === "object"
            ? token.options.animation
            : {}),
          previousLight1: { ...presetLight1 },
          previousLight2: { ...presetLight2 }
        };

        if (customMask) {
          token.options.animation.light = animationName;

          token.options.animation.customLightMask =
            customMask;

          token.options.animation.customLightRotate =
            customRotate;

          if (customRpm) {
            token.options.animation.customLightRpm =
              customRpm;
          } else {
            delete token.options.animation.customLightRpm;
          }
        } else {
          delete token.options.animation.light;
          delete token.options.animation.customLightMask;
          delete token.options.animation.customLightRotate;
          delete token.options.animation.customLightRpm;
          delete token.options.animation.customLightDarkvision;
        }
      }

      token.place_sync_persist();

      console.log("toggleLightPreset:", {
        token: token.options?.name,
        preset: preset.name,
        alreadyApplied,
        light1: token.options.light1,
        light2: token.options.light2,
        animation: token.options.animation
      });
    });

    return;
  }

  if (cmd.command === "toggleVisionType") {
    void (async () => {
      const allowedSenses = new Set([
        "vision",
        "truesight",
        "devilsight"
      ]);

      const sense = String(cmd.sense || "");

      if (!allowedSenses.has(sense)) {
        console.warn(
          "toggleVisionType: invalid sense",
          sense
        );

        return;
      }

      if (cmd.feetPrompt) {
        const promptedFeet =
          await avttShowPrompt({
            title:
              cmd.feetPrompt.title ??
              "Vision Radius",

            label:
              cmd.feetPrompt.label,

            placeholder:
              cmd.feetPrompt.placeholder,

            defaultValue:
              cmd.feetPrompt.defaultValue ??
              cmd.feet,

            min:
              cmd.feetPrompt.min,

            max:
              cmd.feetPrompt.max,

            okText:
              cmd.feetPrompt.okText,

            cancelText:
              cmd.feetPrompt.cancelText
          });

        if (promptedFeet === null) {
          console.log(
            "toggleVisionType: cancelled by user"
          );

          return;
        }

        cmd.feet =
          promptedFeet;
      }

      const feetNumber =
        Number(cmd.feet ?? 0);

      if (
        !Number.isFinite(feetNumber) ||
        feetNumber < 0
      ) {
        console.warn(
          "toggleVisionType: invalid feet",
          cmd.feet
        );

        return;
      }

      const feet =
        String(feetNumber);

      const color = String(
        cmd.color ||
        "rgba(142, 142, 142, 1)"
      );

      CURRENTLY_SELECTED_TOKENS.forEach(id => {
        const token =
          window.TOKEN_OBJECTS?.[id];

        if (!token) return;

        const current =
          token.options[sense] || {
            feet: "0",
            color
          };

        const alreadyApplied =
          Number(current.feet || 0) > 0 &&
          String(current.feet) === feet &&
          String(current.color || "") === color;

        token.options[sense] =
          alreadyApplied
            ? {
                ...current,
                feet: "0"
              }
            : {
                feet,
                color
              };

        token.place_sync_persist();

        console.log(
          "toggleVisionType:",
          {
            token:
              token.options?.name,

            sense,
            alreadyApplied,
            value:
              token.options[sense]
          }
        );
      });
    })().catch(error => {
      console.error(
        "toggleVisionType failed:",
        error
      );
    });

    return;
  }

  if (cmd.command === "toggleAura") {
    CURRENTLY_SELECTED_TOKENS.forEach(id => {
      const token = window.TOKEN_OBJECTS[id];
      if (!token) return;

      token.options.auraVisible = !token.options.auraVisible;
      token.place_sync_persist();

      console.log("toggleAura:", {
        token: token.options?.name,
        auraVisible: token.options.auraVisible
      });
    });

    return;
  }

  if (cmd.command === "toggleAuraPreset") {
    const preset = cmd.preset;

    if (!preset) {
      console.warn("toggleAuraPreset: missing preset");
      return;
    }

    const normalizeAura = aura => ({
      feet: String(aura?.feet ?? "0"),
      color: String(aura?.color ?? "rgba(0, 0, 0, 0)")
    });

    const presetAura1 = normalizeAura(preset.aura1);
    const presetAura2 = normalizeAura(preset.aura2);
    const presetAnimation = preset.animation || "";

    CURRENTLY_SELECTED_TOKENS.forEach(id => {
      const token = window.TOKEN_OBJECTS[id];
      if (!token) return;

      const tokenAura1 = normalizeAura(token.options.aura1);
      const tokenAura2 = normalizeAura(token.options.aura2);
      const tokenAnimation =
        token.options.animation?.aura ||
        token.options.animation ||
        "";

      const alreadyApplied =
        token.options.auraVisible === true &&
        tokenAura1.feet === presetAura1.feet &&
        tokenAura1.color === presetAura1.color &&
        tokenAura2.feet === presetAura2.feet &&
        tokenAura2.color === presetAura2.color &&
        String(tokenAnimation || "") === String(presetAnimation || "");

      if (alreadyApplied) {
        token.options.auraVisible = false;
      } else {
        token.options.aura1 = { ...presetAura1 };
        token.options.aura2 = { ...presetAura2 };
        token.options.auraVisible = true;

        const customAuraMask = String(cmd.customAuraMask || "").trim();

        token.options.animation = {
          ...(typeof token.options.animation === "object" ? token.options.animation : {}),
          aura: presetAnimation || token.options.animation?.aura || "none"
        };

        if (customAuraMask) {
          token.options.animation.customAuraMask = customAuraMask;
          token.options.animation.customAuraRotate = cmd.customAuraRotate === true;
        } else {
          delete token.options.animation.customAuraMask;
          delete token.options.animation.customAuraRotate;
        }
      }

      token.place_sync_persist();

      console.log("toggleAuraPreset:", {
        token: token.options?.name,
        preset: preset.name,
        alreadyApplied,
        auraVisible: token.options.auraVisible
      });
    });

    return;
  }

  if (
    cmd.command ===
      "applyPcRollBuff"
  ) {
    try {
      avttApplyPcRollBuff(
        cmd
      );
    } catch (error) {
      console.error(
        "applyPcRollBuff: update failed",
        {
          buff:
            cmd.buff,

          value:
            cmd.value,

          enabled:
            cmd.enabled,

          error
        }
      );
    }

    return;
  }

  if (
    cmd.command ===
      "refreshPcRollBuffCatalog"
  ) {
    try {
      const catalog =
        avttGetPcRollBuffCatalog();

      window.postMessage(
        {
          type:
            "AVTT_ROLL_BUFF_CATALOG",

          catalog
        },
        "*"
      );

      console.log(
        "Published Roll Buff catalog",
        {
          categoryCount:
            catalog.categoryCount,

          buffCount:
            catalog.buffCount
        }
      );
    } catch (error) {
      console.error(
        "refreshPcRollBuffCatalog failed",
        error
      );
    }

    return;
  }

  if (
    cmd.command ===
      "applyPcRollSetting"
  ) {
    void (async () => {
      try {
        const valuePrompt =
          cmd.valuePrompt;

        if (valuePrompt) {
          const promptedValue =
            await avttShowPrompt({
              title:
                valuePrompt.title ??
                "Roll Setting Value",

              label:
                valuePrompt.label,

              placeholder:
                valuePrompt.placeholder,

              defaultValue:
                valuePrompt.defaultValue ??
                cmd.value,

              okText:
                valuePrompt.okText,

              cancelText:
                valuePrompt.cancelText
            });

          if (promptedValue === null) {
            console.log(
              "applyPcRollSetting: cancelled by user"
            );

            return;
          }

          cmd.value =
            String(promptedValue).trim();
        }

        avttApplyPcRollSetting(
          cmd
        );
      } catch (error) {
        console.error(
          "applyPcRollSetting: update failed",
          {
            setting:
              cmd.setting,

            value:
              cmd.value,

            error
          }
        );
      }
    })();

    return;
  }

  if (
    cmd.command ===
      "applyPcStatEffect" &&
    Object.hasOwn(
      AVTT_PC_STAT_EFFECT_HANDLERS,
      String(cmd.stat || "")
    )
  ) {
    void (async () => {
      try {
        const valuePrompt =
          cmd.valuePrompt;

        if (valuePrompt) {
          const promptedValue =
            await avttShowPrompt({
              title:
                valuePrompt.title ??
                "Enter Value",

              label:
                valuePrompt.label,

              placeholder:
                valuePrompt.placeholder,

              defaultValue:
                valuePrompt.defaultValue ??
                cmd.value,

              min:
                valuePrompt.min,

              max:
                valuePrompt.max,

              okText:
                valuePrompt.okText,

              cancelText:
                valuePrompt.cancelText
            });

          if (promptedValue === null) {
            console.log(
              "applyPcStatEffect: cancelled by user"
            );

            return;
          }

          cmd.value =
            promptedValue;
        }

        await avttDispatchPcStatEffect(
          cmd
        );
      } catch (error) {
        console.error(
          "applyPcStatEffect: direct D&D Beyond update failed",
          {
            stat:
              cmd.stat,

            error
          }
        );
      }
    })();

    return;
  }

  if (cmd.command === "applyPcStatEffect") {
    const aliases = {
      ac: "armorClass",
      armorclass: "armorClass",
      speed: "speed",
      movement: "speed",
      maxhp: "maxHp",
      maximumhp: "maxHp",
      str: "STR",
      strength: "STR",
      dex: "DEX",
      dexterity: "DEX",
      con: "CON",
      constitution: "CON",
      int: "INT",
      intelligence: "INT",
      wis: "WIS",
      wisdom: "WIS",
      cha: "CHA",
      charisma: "CHA"
    };

    const rawStat =
      String(cmd.stat || "")
        .trim();

    const stat =
      aliases[rawStat.toLowerCase()] ||
      rawStat;

    const validStats =
      new Set([
        "armorClass",
        "speed",
        "maxHp",
        "STR",
        "DEX",
        "CON",
        "INT",
        "WIS",
        "CHA"
      ]);

    if (!validStats.has(stat)) {
      console.warn(
        "applyPcStatEffect: invalid stat",
        stat
      );
      return;
    }

    const operation =
      String(cmd.operation || "add");

    const validOperations =
      new Set([
        "add",
        "subtract",
        "multiply",
        "divide",
        "set"
      ]);

    if (!validOperations.has(operation)) {
      console.warn(
        "applyPcStatEffect: invalid operation",
        operation
      );
      return;
    }

    const value =
      Number(cmd.value);

    if (!Number.isFinite(value)) {
      console.warn(
        "applyPcStatEffect: invalid value",
        cmd.value
      );
      return;
    }

    if (
      operation === "divide" &&
      value === 0
    ) {
      console.warn(
        "applyPcStatEffect: cannot divide by zero"
      );
      return;
    }

    const effectName =
      String(
        cmd.effectName ||
        "Stream Deck Effect"
      ).trim() ||
      "Stream Deck Effect";

    const effectId =
      String(
        cmd.effectId ||
        `${stat}:${effectName}`
      );

    const selectedIds =
      typeof CURRENTLY_SELECTED_TOKENS !==
        "undefined" &&
      Array.isArray(CURRENTLY_SELECTED_TOKENS)
        ? CURRENTLY_SELECTED_TOKENS
        : [];

    console.log(
      "applyPcStatEffect: selected IDs",
      selectedIds
    );

    let changed = 0;

    selectedIds.forEach(tokenId => {
      const token =
        window.TOKEN_OBJECTS?.[tokenId];

      if (!token) {
        console.warn(
          "applyPcStatEffect: token not found",
          tokenId
        );
        return;
      }

      if (
        token.options?.itemType !== "pc"
      ) {
        console.warn(
          "applyPcStatEffect: selected token is not a PC",
          {
            tokenId,
            name: token.options?.name,
            itemType:
              token.options?.itemType
          }
        );
        return;
      }

      const allEffects =
        token.options.avttPcEffects &&
        typeof token.options.avttPcEffects ===
          "object"
          ? {
              ...token.options.avttPcEffects
            }
          : {};

      const statEffects =
        Array.isArray(allEffects[stat])
          ? [
              ...allEffects[stat]
            ]
          : [];

      const nextEffect = {
        id: effectId,
        name: effectName,
        operation,
        value,
        updatedAt: Date.now()
      };

      const existingIndex =
        statEffects.findIndex(effect =>
          String(effect?.id || "") ===
          effectId
        );

      if (existingIndex >= 0) {
        statEffects[existingIndex] =
          nextEffect;
      } else {
        statEffects.push(
          nextEffect
        );
      }

      allEffects[stat] =
        statEffects;

      token.options.avttPcEffects =
        allEffects;

      token.place_sync_persist();

      changed += 1;
    });

    console.log(
      "applyPcStatEffect:",
      {
        stat,
        operation,
        value,
        effectName,
        effectId,
        changed
      }
    );

    return;
  }

  if (
    cmd.command ===
      "clearPcStatEffects"
  ) {
    void (async () => {
      try {
        await avttClearPcStatEffects(
          cmd
        );
      } catch (error) {
        console.error(
          "clearPcStatEffects: direct D&D Beyond clear failed",
          {
            scope:
              cmd.scope,

            stat:
              cmd.stat,

            error
          }
        );
      }
    })();

    return;
  }

  if (cmd.command === "toggleCondition") {
    const mode = cmd.mode || "condition";
    const condition = String(cmd.condition || "Prone");

    avttInstallConditionAutoRemove();
    avttAddStatusDescriptions();
    if (mode === "promptConditions" || mode === "promptMarkers") {
      void avttApplyChosenConditions(cmd, mode === "promptMarkers" ? "markers" : "conditions");
      return;
    }
    // The button's Info Text, set before the condition is drawn so its info
    // box uses it (a marker's goes by its color, which AboveVTT names it).
    if (cmd.infoText || cmd.infoTag) {
      if (mode === "customMarker") {
        avttSetConditionInfo(String(cmd.markerColor || "#ff0000"), { text: cmd.infoText, title: cmd.infoTitle || cmd.markerText || "", tag: cmd.infoTag });
      } else {
        avttSetConditionInfo(condition, { text: cmd.infoText, tag: cmd.infoTag });
      }
    }
    const tokens = CURRENTLY_SELECTED_TOKENS.map(id => window.TOKEN_OBJECTS[id]).filter(Boolean);

    // Ask for Duration: when the press would add the condition, a prompt
    // asks for the rounds, with Add / Add (Remove with Timer). Tokens that
    // already have it keep it (a press with all of them having it just
    // removes it, as without the prompt).
    const adding = tokens.filter(token => !avttTokenHasCondition(token, mode, condition, cmd));
    if (cmd.promptDuration && adding.length) {
      void (async () => {
        const choice = await avttShowConditionTimerPrompt({
          name: mode === "customMarker" ? String(cmd.markerText || condition) : condition,
          rounds: cmd.duration,
          countAt: cmd.countAt
        });
        if (!choice) {
          console.log("toggleCondition: cancelled at the duration prompt");
          return;
        }
        const timed = { ...cmd, duration: choice.duration, removeOnTurnStart: choice.autoRemove, countAt: choice.countAt };
        adding.forEach(token => avttToggleConditionOnToken(token, timed, mode, condition));
        console.log("toggleCondition:", condition, choice.duration ? `(${choice.duration} rounds, ${choice.countAt} of turn${choice.autoRemove ? ", auto remove" : ""})` : "(no timer)");
      })();
      return;
    }

    tokens.forEach(token => avttToggleConditionOnToken(token, cmd, mode, condition));

    console.log("toggleCondition:", condition, cmd.duration ? `(${cmd.duration} rounds, ${cmd.countAt === "start" ? "start" : "end"} of turn${cmd.removeOnTurnStart ? ", auto remove" : ""})` : "");
    return;
  }

  if (cmd.command === "toggleMarker") {
    const color = cmd.color || "#ff0000";
    const text = cmd.text || "Marked";

    CURRENTLY_SELECTED_TOKENS.forEach(id => {
      const token = window.TOKEN_OBJECTS[id];
      if (!token) return;

      const customConditions = token.options.custom_conditions || [];

      const exactMatch = customConditions.find(c =>
        c.name === color && c.text === text
      );

      if (exactMatch) {
        token.removeCondition(color);
      } else {
        token.addCondition(color, text);
      }

      token.place_sync_persist();
    });

    return;
  }

  if (cmd.command === "clearMarkers") {
    if (cmd.prompt) {
      void avttClearChosenMarkers();
      return;
    }

    CURRENTLY_SELECTED_TOKENS.forEach(id => {
      const token = window.TOKEN_OBJECTS[id];
      if (!token) return;

      const isPc =
        token.options?.itemType === "pc" &&
        token.options?.characterId;

      if (isPc) {
        const characterId =
          String(token.options.characterId);

        token.options.conditions = [];
        token.options.custom_conditions = [];

        const pc =
          (window.pcs || []).find(entry =>
            String(entry.characterId) === characterId ||
            entry.name === token.options?.name
          );

        if (pc) {
          pc.conditions = [];
        }

        window.update_pc_with_data?.(
          characterId,
          {
            conditions: []
          }
        );

        token.place_sync_persist();

        console.log(
          "clearMarkers: directly cleared PC conditions",
          {
            characterId,
            token: token.options?.name
          }
        );

        return;
      }

      const customConditions = [
        ...(token.options.custom_conditions || [])
      ];

      customConditions.forEach(condition => {
        token.removeCondition(condition.name);
      });

      const nativeConditions = [
        ...(token.options.conditions || [])
      ];

      nativeConditions.forEach(condition => {
        const name =
          typeof condition === "string"
            ? condition
            : condition.name;

        if (name) {
          token.removeCondition(name);
        }
      });

      token.place_sync_persist();
    });

    return;
  }

  if (cmd.command === "nextInitiative") {
    const rows = [...document.querySelectorAll("#combat_area tr.CTToken")];
    if (!rows.length) return;

    const currentIndex = rows.findIndex(r => r.getAttribute("data-current") === "1");
    const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % rows.length;

    rows.forEach(r => r.removeAttribute("data-current"));
    rows[nextIndex].setAttribute("data-current", "1");

    update_carousel_combat_tracker?.();
    update_peer_communication_with_combat_tracker_data?.();

    console.log("AVTT next initiative:", rows[nextIndex].getAttribute("data-name"));
    return;
  }

  if (cmd.command === "previousInitiative") {
    const rows = [...document.querySelectorAll("#combat_area tr.CTToken")];
    if (!rows.length) return;

    const currentIndex = rows.findIndex(r => r.getAttribute("data-current") === "1");
    const prevIndex = currentIndex === -1
      ? rows.length - 1
      : (currentIndex - 1 + rows.length) % rows.length;

    rows.forEach(r => r.removeAttribute("data-current"));
    rows[prevIndex].setAttribute("data-current", "1");

    update_carousel_combat_tracker?.();
    update_peer_communication_with_combat_tracker_data?.();

    console.log("AVTT previous initiative:", rows[prevIndex].getAttribute("data-name"));
    return;
  }

  if (cmd.command === "rollWithPrompt") {
    void (async () => {
      try {
        const allowedDiceTypes =
          new Set([
            "d4",
            "d6",
            "d8",
            "d10",
            "d12",
            "d20",
            "d100"
          ]);

        const diceType =
          allowedDiceTypes.has(
            String(
              cmd.diceType || "d20"
            ).toLowerCase()
          )
            ? String(
                cmd.diceType || "d20"
              ).toLowerCase()
            : "d20";

        let numberOfDice =
          Number(
            cmd.numberOfDice ?? 1
          );

        let bonus =
          Number(
            cmd.bonus ?? 0
          );

        if (cmd.numberOfDicePrompt) {
          const promptedNumberOfDice =
            await avttShowPrompt({
              title:
                cmd.numberOfDicePrompt.title ??
                "Number of Dice",

              label:
                cmd.numberOfDicePrompt.label ??
                "Enter the number of dice",

              placeholder:
                cmd.numberOfDicePrompt.placeholder ??
                "1",

              defaultValue:
                cmd.numberOfDicePrompt.defaultValue ??
                (
                  Number.isFinite(numberOfDice)
                    ? numberOfDice
                    : 1
                ),

              min:
                cmd.numberOfDicePrompt.min ??
                1,

              okText:
                cmd.numberOfDicePrompt.okText,

              cancelText:
                cmd.numberOfDicePrompt.cancelText
            });

          if (
            promptedNumberOfDice === null
          ) {
            console.log(
              "rollWithPrompt: cancelled while entering number of dice"
            );

            return;
          }

          numberOfDice =
            Number(
              promptedNumberOfDice
            );
        }

        if (cmd.bonusPrompt) {
          const promptedBonus =
            await avttShowPrompt({
              title:
                cmd.bonusPrompt.title ??
                "Roll Bonus",

              label:
                cmd.bonusPrompt.label ??
                "Enter the roll bonus",

              placeholder:
                cmd.bonusPrompt.placeholder ??
                "0",

              defaultValue:
                cmd.bonusPrompt.defaultValue ??
                (
                  Number.isFinite(bonus)
                    ? bonus
                    : 0
                ),

              okText:
                cmd.bonusPrompt.okText,

              cancelText:
                cmd.bonusPrompt.cancelText
            });

          if (
            promptedBonus === null
          ) {
            console.log(
              "rollWithPrompt: cancelled while entering bonus"
            );

            return;
          }

          bonus =
            Number(
              promptedBonus
            );
        }

        if (
          !Number.isFinite(numberOfDice) ||
          numberOfDice < 1
        ) {
          console.error(
            "rollWithPrompt: number of dice must be at least 1",
            {
              numberOfDice
            }
          );

          return;
        }

        if (
          !Number.isFinite(bonus)
        ) {
          console.error(
            "rollWithPrompt: bonus must be a number",
            {
              bonus
            }
          );

          return;
        }

        numberOfDice =
          Math.max(
            1,
            Math.floor(
              numberOfDice
            )
          );

        const normalizedBonus =
          Math.trunc(
            bonus
          );

        const requestedRollMode =
          [
            "advantage",
            "disadvantage",
            "prompt"
          ].includes(
            String(
              cmd.rollMode ||
              "normal"
            )
          )
            ? String(
                cmd.rollMode
              )
            : "normal";

        let resolvedRollMode =
          requestedRollMode;

        if (
          requestedRollMode ===
          "prompt"
        ) {
          resolvedRollMode =
            await avttShowRollModePrompt({
              title:
                "Choose Roll Mode",

              label:
                String(
                  cmd.action ||
                  "Stream Deck"
                ).trim()
            });

          if (
            resolvedRollMode === null
          ) {
            console.log(
              "rollWithPrompt: roll mode selection cancelled"
            );

            return;
          }
        }

        const diceExpression =
          resolvedRollMode ===
          "advantage"
            ? `2${diceType}kh1`
            : resolvedRollMode ===
                "disadvantage"
              ? `2${diceType}kl1`
              : `${numberOfDice}${diceType}`;

        const expression =
          diceExpression +
          (
            normalizedBonus > 0
              ? `+${normalizedBonus}`
              : normalizedBonus < 0
                ? `${normalizedBonus}`
                : ""
          );

        let rollType =
          cmd.rollType ||
          "check";

        if (
          rollType === "damage" &&
          cmd.damageType
        ) {
          rollType =
            String(
              cmd.damageType
            ).toLowerCase() +
            " damage";
        }

        const roll = {
          expression,

          rollType,

          action:
            String(
              cmd.action ||
              "Stream Deck"
            ).trim() ||
            "Stream Deck"
        };

        console.log(
          "rollWithPrompt sending roll:",
          roll
        );

        window.postMessage(
          {
            type:
              "AVTT_BRIDGE_ROLL",

            roll
          },
          "*"
        );
      } catch (error) {
        console.error(
          "rollWithPrompt failed",
          error
        );
      }
    })();

    return;
  }

  if (cmd.command === "rollSelectedAbility") {
    (async () => {
      try {
        const ability = (cmd.ability || "str").toLowerCase();
        const label = cmd.label || `{name} ${ability.toUpperCase()} Check`;

        window.postMessage({
          type: "AVTT_BRIDGE_COMMAND",
          command: {
            command: "rollSelectedFormula",
            formula: `1d20 + {${ability}}`,
            label,
            rollType: "check"
          }
        }, "*");
      } catch (err) {
        console.error("rollSelectedAbility error:", err);
      }
    })();

    return;
  }

  if (cmd.command === "rollSelectedFormula") {
    (async () => {
      try {
        const formula = cmd.formula || "1d20";
        const label = cmd.label || "Selected Token Roll";

        const needsSelectedToken = /\{[^}]+\}/.test(formula) || /\{[^}]+\}/.test(label);

        if (needsSelectedToken && !(await window.AVTTBridge.refresh())) {
          console.warn("rollSelectedFormula: no selected monster/token");
          return;
        }

        const expression = needsSelectedToken
          ? window.AVTTBridge.resolveFormula(formula)
          : formula.replace(/\s+/g, "");

        const action = needsSelectedToken
          ? window.AVTTBridge.resolveLabel(label)
          : label;

        const roll = {
          expression,
          rollType: cmd.rollType || "check",
          action
        };

        console.log("rollSelectedFormula sending roll:", {
          formula,
          expression,
          label: action
        });

        window.postMessage({
          type: "AVTT_BRIDGE_ROLL",
          roll
        }, "*");      } catch (err) {
        console.error("rollSelectedFormula error:", err);
      }
    })();

    return;
  }

  if (cmd.command === "rollSelectedAction") {
    (async () => {
      try {
        const part = cmd.part || "all";
        const slot = cmd.slot ? Number(cmd.slot) : null;
        const actionName = cmd.action;

        const tokenId = CURRENTLY_SELECTED_TOKENS?.[0];
        const token = TOKEN_OBJECTS?.[tokenId];

        if (!token) {
          console.warn("rollSelectedAction: no selected token");
          return;
        }

        const monsterId = token.options.monster || token.options.stat || token.options.itemId;
        let monster = cached_monster_items?.[monsterId]?.monsterData;

        if (!monster) {
          open_selected_token_stat?.();
          await new Promise(resolve => setTimeout(resolve, 2500));
          monster = cached_monster_items?.[monsterId]?.monsterData;
        }

        if (!monster) {
          console.warn("rollSelectedAction: no monster data found", monsterId);
          return;
        }

        const allRolls = actionRolls;

        const actionNames = [...new Set(allRolls.map(r => r.name).filter(Boolean))];

        const selectedAction = slot
          ? actionNames[slot - 1]
          : actionName;

        const rolls = allRolls
          .filter(r => !selectedAction || r.name === selectedAction)
          .filter(r => {
            if (part === "all") return true;
            if (part === "attack") return r.rollType === "to hit";
            if (part === "damage") return r.rollType === "damage";
            return true;
          });

        if (!rolls.length) {
          console.warn("rollSelectedAction: no matching rolls", {
            slot,
            selectedAction,
            part,
            available: actionNames
          });
          return;
        }

        rolls.forEach((r, i) => {
          setTimeout(() => {
            window.postMessage({
              type: "AVTT_BRIDGE_ROLL",
              roll: {
                expression: r.expression,
                rollType: r.rollType,
                action: `${monster.name} ${r.name}`,
                damageType: r.damageType || undefined
              }
            }, "*");
          }, i * 500);
        });

        console.log("rollSelectedAction:", {
          token: monster.name,
          slot,
          selectedAction,
          part,
          rolls
        });
      } catch (err) {
        console.error("rollSelectedAction error:", err);
      }
    })();

    return;
  }

  if (cmd.command === "getSelectedTokenInfo") {
    (async () => {
      try {
        const tokenId = CURRENTLY_SELECTED_TOKENS?.[0];
        const token = TOKEN_OBJECTS?.[tokenId];

        if (!token) {
          window.postMessage({
            type: "AVTT_SELECTED_TOKEN_INFO",
            tokenInfo: null
          }, "*");
          return;
        }

        const monsterId = token.options.monster || token.options.stat || token.options.itemId;
        let monster = cached_monster_items?.[monsterId]?.monsterData;

        if (!monster) {
          open_selected_token_stat?.();
          await new Promise(resolve => setTimeout(resolve, 2500));
          monster = cached_monster_items?.[monsterId]?.monsterData;
        }

        const actionRolls = monster
          ? [...new DOMParser()
              .parseFromString(monster.actionsDescription || "", "text/html")
              .querySelectorAll("[data-dicenotation]")]
              .map(el => ({
                name: el.getAttribute("data-rollaction"),
                expression: el.getAttribute("data-dicenotation"),
                rollType: el.getAttribute("data-rolltype"),
                damageType: el.getAttribute("data-rolldamagetype")
              }))
          : [];

        const actionNames = [...new Set(actionRolls.map(r => r.name).filter(Boolean))];

        const tokenInfo = {
          tokenId,
          name: token.options.name || monster?.name || "Selected Token",
          hp: token.options.hitPointInfo?.current ?? token.options.hp ?? null,
          maxHp: token.options.hitPointInfo?.maximum ?? token.options.max_hp ?? null,
          ac: token.options.armorClass ?? monster?.armorClass ?? null,
          actions: actionNames.map((name, index) => ({
            slot: index + 1,
            name
          }))
        };

        window.postMessage({
          type: "AVTT_SELECTED_TOKEN_INFO",
          tokenInfo
        }, "*");

        console.log("getSelectedTokenInfo:", tokenInfo);
      } catch (err) {
        console.error("getSelectedTokenInfo error:", err);
      }
    })();

    return;
  }

if (cmd.command === "getSelectedActions") {
  (async () => {

    if (!(await window.AVTTBridge.refresh())) {
      window.postMessage({
        type: "AVTT_SELECTED_ACTIONS",
        actions: []
      }, "*");
      return;
    }

    window.postMessage({
      type: "AVTT_SELECTED_ACTIONS",
      actions: window.AVTTBridge.actionNames.map((name, i) => ({
        slot: i + 1,
        name
      }))
    }, "*");

    console.log(
      "getSelectedActions:",
      window.AVTTBridge.actionNames
    );

  })();

  return;
}

});