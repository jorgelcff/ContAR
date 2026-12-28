import React, { useState } from 'react';
import { STANDARD_BONES } from '../../utils/BoneMapper';

/** Aids for looking inside a character's skeleton and mouth. Not for authors: `?dev`. */

const BONE_LABELS = {
  hips: 'Quadril', spine: 'Coluna', chest: 'Tórax', upperChest: 'Tórax superior',
  neck: 'Pescoço', head: 'Cabeça', jaw: 'Mandíbula',
  leftShoulder: 'Ombro esq.', leftUpperArm: 'Braço esq.', leftLowerArm: 'Antebraço esq.', leftHand: 'Mão esq.',
  rightShoulder: 'Ombro dir.', rightUpperArm: 'Braço dir.', rightLowerArm: 'Antebraço dir.', rightHand: 'Mão dir.',
  leftUpperLeg: 'Coxa esq.', leftLowerLeg: 'Perna esq.', leftFoot: 'Pé esq.',
  rightUpperLeg: 'Coxa dir.', rightLowerLeg: 'Perna dir.', rightFoot: 'Pé dir.',
};

function buildRigReport({
  debugSnapshot,
  boneCatalogSnapshot,
  meshCatalogSnapshot,
  blendshapeSnapshot,
  manualJawBoneName,
  mouthMarkerInfo,
  boneMapperInfo,
  boneMapper,
}) {
  const lines = [];
  lines.push("=== CONTАР RIG REPORT ===");
  lines.push(
    `skeletonSource=${boneMapperInfo?.source ?? "unknown"}  resolvedBones=${boneMapperInfo?.resolvedCount ?? 0}`,
  );
  lines.push(`mode=${debugSnapshot.mode}`);
  lines.push(`analyserReady=${debugSnapshot.analyserReady}`);
  lines.push(`mouthTargets=${debugSnapshot.mouthTargetCount ?? 0}`);
  lines.push(`arkitVisemes=${debugSnapshot.hasArkitVisemes ? 'yes' : 'no'}`);
  lines.push(`jawBones=${debugSnapshot.jawBoneCount ?? 0}`);
  lines.push(`manualJawBone=${manualJawBoneName || "(auto)"}`);
  lines.push(
    `mouthMarker=${mouthMarkerInfo.source}${mouthMarkerInfo.name ? `:${mouthMarkerInfo.name}` : ""}`,
  );
  lines.push(`bonesCount=${boneCatalogSnapshot.length}`);
  lines.push(`meshesCount=${meshCatalogSnapshot.length}`);
  lines.push(`blendshapeCount=${blendshapeSnapshot.length}`);

  // Bone mapping — standard → avatar bone name
  if (boneMapper && boneMapper.resolvedCount > 0) {
    lines.push("--- bone mapping ---");
    const mapped = boneMapper.toObject();
    for (const [standard, bone] of Object.entries(mapped)) {
      lines.push(`  ${standard.padEnd(16)} → ${bone?.name ?? "?"}`);
    }
  }

  lines.push("--- all bones ---");
  boneCatalogSnapshot.forEach((name) => lines.push(`  ${name}`));
  lines.push("--- meshes ---");
  meshCatalogSnapshot.forEach((name) => lines.push(`  ${name}`));
  lines.push("--- blendshapes ---");
  blendshapeSnapshot.forEach((item) => {
    const mesh = item.meshName || "(unknown mesh)";
    const name = item.name || `index:${item.index ?? "?"}`;
    lines.push(`  ${mesh}::${name}`);
  });
  return lines.join("\n");
}

export function RigPanel({
  debugSnapshot, mouthMarkerInfo, boneMapperInfo, boneMapperRef,
  boneCatalogSnapshot, meshCatalogSnapshot, blendshapeSnapshot,
  boneOverrides, setBoneOverrides, manualJawBoneName, setManualJawBoneName,
  aiMapState, onAiMapBones, hasSyntheticJaw, jawPlacementMode, onPlaceJaw,
}) {
  const [rigCopyState, setRigCopyState] = useState("");
  const handleCopyRigReport = async () => {
    const report = buildRigReport({
      debugSnapshot,
      boneCatalogSnapshot,
      meshCatalogSnapshot,
      blendshapeSnapshot,
      manualJawBoneName,
      mouthMarkerInfo,
      boneMapperInfo,
      boneMapper: boneMapperRef.current,
    });
    try {
      await navigator.clipboard.writeText(report);
      setRigCopyState("Rig report copied");
      window.setTimeout(() => setRigCopyState(""), 1500);
    } catch {
      setRigCopyState("Failed to copy");
      window.setTimeout(() => setRigCopyState(""), 1500);
    }
  };

  return (
    <>
      <div className="absolute right-3 top-3 z-20 rounded-md border border-cyan-700/70 bg-cyan-950/75 px-3 py-2 text-xs text-cyan-100">
        <p className="font-semibold uppercase tracking-wide text-cyan-200">
          Lip Sync
        </p>
        <p>Open: {debugSnapshot.mouthOpen.toFixed(2)}</p>
        <p>RMS: {debugSnapshot.rms.toFixed(3)}</p>
        <p>Voice Band: {debugSnapshot.speechBand.toFixed(3)}</p>
        <p>Mode: {debugSnapshot.mode}</p>
        <p>Analyser: {debugSnapshot.analyserReady ? "ready" : "missing"}</p>
        <p>Mouth Targets: {debugSnapshot.mouthTargetCount || 0}</p>
        <p>Jaw Bones: {debugSnapshot.jawBoneCount || 0}</p>
        <p>
          Mouth Marker: {mouthMarkerInfo.source}
          {mouthMarkerInfo.name ? ` (${mouthMarkerInfo.name})` : ""}
        </p>
      </div>
      <div className="absolute left-3 top-3 bottom-3 z-20 w-96 overflow-y-auto rounded-md border border-amber-700/70 bg-amber-950/90 px-3 py-2 text-xs text-amber-100">
        <p className="font-semibold uppercase tracking-wide text-amber-200">
          Rig Debug
        </p>
        <p>
          Esqueleto detectado:{" "}
          <span className="font-bold text-amber-300">
            {boneMapperInfo.source}
          </span>{" "}
          ({boneMapperInfo.resolvedCount} padrões mapeados)
        </p>
        <p>
          Ossos totais: {boneCatalogSnapshot.length} · Meshes:{" "}
          {meshCatalogSnapshot.length}
        </p>
        <button
          onClick={handleCopyRigReport}
          className="mt-2 w-full rounded border border-amber-700 bg-amber-900/60 px-2 py-1 text-xs text-amber-100 hover:bg-amber-800/70"
        >
          Copy rig report
        </button>
        {rigCopyState && (
          <p className="mt-1 text-xs text-amber-300">{rigCopyState}</p>
        )}

        <button
          onClick={onAiMapBones}
          disabled={aiMapState === "loading"}
          className="mt-2 w-full rounded border border-amber-600 bg-amber-800/60 px-2 py-1 text-xs text-amber-100 hover:bg-amber-700/70 disabled:opacity-50"
        >
          {aiMapState === "loading"
            ? "Mapeando com IA..."
            : "Mapear ossos com IA"}
        </button>
        {aiMapState.startsWith("ok") && (
          <p className="mt-1 text-xs text-green-400">
            {aiMapState.split(":")[1]} ossos mapeados — pose reaplicada
          </p>
        )}
        {aiMapState === "error" && (
          <p className="mt-1 text-xs text-red-400">
            Erro ao chamar a API
          </p>
        )}

        <p className="mt-3 font-semibold text-amber-200">
          Calibrar mapeamento de ossos
        </p>
        <p className="text-xs text-amber-400 mb-1">
          Selecione qual osso do avatar corresponde a cada parte do corpo.
          "Auto" usa a detecção automática.
        </p>
        {STANDARD_BONES.map((standard) => (
          <div key={standard} className="flex items-center gap-1 mt-1">
            <span className="w-28 shrink-0 text-amber-300">
              {BONE_LABELS[standard] ?? standard}
            </span>
            <select
              value={boneOverrides[standard] ?? ""}
              onChange={(e) =>
                setBoneOverrides((prev) => ({
                  ...prev,
                  [standard]: e.target.value,
                }))
              }
              className="flex-1 rounded border border-amber-700 bg-amber-950 px-1 py-0.5 text-xs text-amber-100"
            >
              <option value="">Auto</option>
              {boneCatalogSnapshot.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        ))}
        {Object.values(boneOverrides).some(Boolean) && (
          <button
            onClick={() => setBoneOverrides({})}
            className="mt-2 w-full rounded border border-red-700 bg-red-950/60 px-2 py-1 text-xs text-red-200 hover:bg-red-900/60"
          >
            Limpar overrides (voltar ao automático)
          </button>
        )}

        <label className="mt-3 block text-amber-300">
          Override mandíbula
        </label>
        <select
          value={manualJawBoneName}
          onChange={(e) => setManualJawBoneName(e.target.value)}
          className="mt-1 w-full rounded border border-amber-700 bg-amber-950 px-2 py-1 text-xs text-amber-100"
        >
          <option value="">Auto detect jaw bone</option>
          {boneCatalogSnapshot.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        {hasSyntheticJaw && (
          <button
            onClick={onPlaceJaw}
            className={`mt-2 w-full rounded border px-2 py-1 text-xs ${
              jawPlacementMode
                ? "border-cyan-400 bg-cyan-500 text-white animate-pulse"
                : "border-cyan-600 bg-cyan-900/60 text-cyan-100 hover:bg-cyan-800/70"
            }`}
          >
            {jawPlacementMode
              ? "Clique na boca do avatar..."
              : "Posicionar mandíbula (clique no modelo)"}
          </button>
        )}
        <p className="mt-2 text-xs text-amber-300">
          Todos os ossos detectados
        </p>
        <ul className="max-h-20 overflow-y-auto rounded border border-amber-900/70 bg-amber-950/60 p-1">
          {boneCatalogSnapshot.slice(0, 40).map((name) => (
            <li key={name} className="truncate" title={name}>
              {name}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-amber-300">Detected meshes</p>
        <ul className="max-h-20 overflow-y-auto rounded border border-amber-900/70 bg-amber-950/60 p-1">
          {meshCatalogSnapshot.slice(0, 20).map((name) => (
            <li key={name} className="truncate" title={name}>
              {name}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

export function BlendshapePanel({ blendshapeSnapshot }) {
  const [blendshapeMeshFilter, setBlendshapeMeshFilter] = useState("all");
  return (
    <div className="absolute right-3 bottom-3 z-20 w-80 max-h-72 overflow-y-auto rounded-md border border-slate-600 bg-slate-950/90 px-3 py-2 text-xs text-slate-100">
      <p className="mb-2 font-semibold uppercase tracking-wide text-slate-300">
        Blendshapes ({blendshapeSnapshot.length})
      </p>
      <label className="mb-2 block text-xs text-slate-400">
        Mesh filter
      </label>
      <select
        value={blendshapeMeshFilter}
        onChange={(e) => setBlendshapeMeshFilter(e.target.value)}
        className="mb-2 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
      >
        <option value="all">All meshes</option>
        {Array.from(
          new Set(blendshapeSnapshot.map((entry) => entry.meshName)),
        ).map((meshName) => (
          <option key={meshName} value={meshName}>
            {meshName}
          </option>
        ))}
      </select>
      {blendshapeSnapshot.length === 0 ? (
        <p className="text-slate-400">
          No morph targets found on this avatar.
        </p>
      ) : (
        <ul className="space-y-1">
          {blendshapeSnapshot
            .filter(
              (entry) =>
                blendshapeMeshFilter === "all" ||
                entry.meshName === blendshapeMeshFilter,
            )
            .map((entry) => (
              <li
                key={entry.key}
                className="flex items-center justify-between gap-2"
              >
                <span
                  className="truncate text-slate-300"
                  title={`${entry.meshName} :: ${entry.name}`}
                >
                  {entry.name}
                </span>
                <span className="text-slate-400">
                  {entry.value.toFixed(2)}
                </span>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
