import { useApp } from '../../store/appStore';
import { MOBILE_APP_FEATURES, DEFAULT_APP_FEATURES, calculateAppDevelopmentCost, calculateAppMonthlyCost, calculateAppRetentionBoost, calculateAppAcquisitionBoost, calculateAppSatisfactionBoost } from '../../sim/mobileApp';
import { fmtMoney, fmtNumber } from '../../sim/geo';
import { Panel, Card, KV, Btn, Badge, Note, Stat, Field, Toggle } from '../ui';
import { useState, useMemo } from 'react';

type FeatureId = keyof typeof MOBILE_APP_FEATURES;

export default function MobileAppPanel() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const setPanel = useApp((s) => s.setPanel);
  const toast = useApp((s) => s.toast);
  const bump = useApp((s) => s.bump);
  void revision;
  if (!world) return null;

  const player = world.operators.find((o) => o.id === world.companyId)!;
  const app = player.mobileApp;

  const allFeatureIds = useMemo(() => Object.keys(MOBILE_APP_FEATURES) as FeatureId[], []);
  const installedFeatures = (app?.features.map(f => f.id) ?? []) as FeatureId[];
  const availableFeatureIds = allFeatureIds.filter((id) => !installedFeatures.includes(id));

  const totalDevCost = calculateAppDevelopmentCost(installedFeatures);
  const totalMonthlyCost = calculateAppMonthlyCost(installedFeatures);
  const retentionBoost = calculateAppRetentionBoost(installedFeatures);
  const acquisitionBoost = calculateAppAcquisitionBoost(installedFeatures);
  const satisfactionBoost = calculateAppSatisfactionBoost(installedFeatures);

  const installFeature = (featureId: FeatureId) => {
    const feature = MOBILE_APP_FEATURES[featureId];
    if (!feature) return;
    
    const cost = feature.developmentCost;
    if (!world.settings.creativeMode && player.cash < cost) {
      toast(`Insufficient funds. Cost: ${fmtMoney(cost)}`, 'error');
      return;
    }
    if (!world.settings.creativeMode) player.cash -= cost;

    if (!player.mobileApp) {
      player.mobileApp = {
        id: 'app-' + player.id,
        operatorId: player.id,
        name: player.shortName + ' App',
        version: '1.0.0',
        features: [],
        developmentCost: 0,
        monthlyMaintenance: 0,
        downloads: 0,
        activeUsers: 0,
        rating: 0,
        launchedAt: world.date,
      };
    }

    player.mobileApp.features.push({ ...MOBILE_APP_FEATURES[featureId as FeatureId] });
    player.mobileApp.developmentCost += feature.developmentCost;
    player.mobileApp.monthlyMaintenance += feature.monthlyCost;
    player.mobileApp.launchedAt = world.date;

    toast(`Feature "${feature.name}" added to app!`, 'success');
    bump(true);
  };

  if (!app) {
    return (
      <Panel title="Mobile App Builder" subtitle="Build your operator's mobile app to boost retention, acquisition, and satisfaction.">
        <Card title="No app yet">
          <p className="mb-3 text-[11px] text-slate-400">Your operator doesn't have a mobile app yet. Build one to unlock powerful customer engagement features.</p>
          <div className="flex flex-wrap gap-2">
            {DEFAULT_APP_FEATURES.map((id) => (
              <Btn key={id} tone="accent" onClick={() => installFeature(id)} className="text-[10px]">
                + {MOBILE_APP_FEATURES[id as FeatureId].name} ({fmtMoney(MOBILE_APP_FEATURES[id as FeatureId].developmentCost)})
              </Btn>
            ))}
          </div>
        </Card>
        <Note tone="info">
          Starter features (Account Management, Bill Payment, Usage Tracker) are cheap. 
          Each feature has a one-time development cost and a monthly maintenance cost, and boosts retention, acquisition, and satisfaction.
        </Note>
      </Panel>
    );
  }

  return (
    <Panel title="Mobile App Builder" subtitle={`${app.name} v${app.version} · ${app.downloads.toLocaleString()} downloads · ${app.activeUsers.toLocaleString()} active users`}>
      {/* App Status */}
      <Card title="App Status">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Stat label="Rating" value={app.rating.toFixed(1)} sub="/ 5.0" />
          <Stat label="Monthly Cost" value={fmtMoney(app.monthlyMaintenance)} sub="maintenance" />
          <Stat label="Retention Boost" value={`${Math.round(retentionBoost * 10000) / 100}%`} sub="churn reduction" />
          <Stat label="Acquisition Boost" value={`${Math.round(acquisitionBoost * 10000) / 100}%`} sub="new subs" />
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Badge tone="accent">Satisfaction: +{satisfactionBoost}</Badge>
          <Badge>Dev Cost: {fmtMoney(app.developmentCost)}</Badge>
          <Badge>Launched: {new Date(app.launchedAt).toLocaleDateString()}</Badge>
        </div>
      </Card>

      {/* Installed Features */}
      <Card title={`Installed Features (${app.features.length})`}>
        <div className="space-y-1.5 max-h-64 overflow-y-auto">
          {app.features.map((f) => (
            <div key={f.id} className="rounded border border-slate-800 bg-slate-900/40 p-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-medium text-slate-100">{f.name}</span>
                <Badge tone="good">Installed</Badge>
              </div>
              <div className="text-[10px] text-slate-500">
                {fmtMoney(f.monthlyCost)}/mo · Retention +{Math.round(f.retentionBoost * 10000) / 100}%
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Available Features */}
      <Card title="Available Features">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-96 overflow-y-auto">
          {(() => {
            const availableIds = (Object.keys(MOBILE_APP_FEATURES) as FeatureId[]).filter((id) => !installedFeatures.includes(id));
            return availableIds.map((id) => {
              const f = MOBILE_APP_FEATURES[id];
              return (
              <div key={id} className="rounded border border-slate-800 bg-slate-900/40 p-2 hover:border-cyan-500/50 transition-colors">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-medium text-slate-100 truncate">{f.name}</span>
                      <Badge tone="accent">+{Math.round(f.retentionBoost * 10000) / 100}% retention</Badge>
                    </div>
                    <p className="mt-0.5 text-[10px] text-slate-400 truncate">{f.description}</p>
                    <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-500">
                      <span>Dev: {fmtMoney(f.developmentCost)}</span>
                      <span>Monthly: {fmtMoney(f.monthlyCost)}</span>
                    </div>
                  </div>
                  <Btn onClick={() => installFeature(id as FeatureId)} disabled={!world.settings.creativeMode && player.cash < f.developmentCost}>
                    Install
                  </Btn>
                </div>
              </div>
            );
          });
        })()}
        </div>
      </Card>

      <Note tone="info">
        Each feature adds development cost (one-time) and monthly maintenance. 
        Features boost <strong>retention</strong> (reduces churn), <strong>acquisition</strong> (attracts new subscribers), and <strong>satisfaction</strong>.
        Downloads, active users and rating are recalculated every month from your subscriber base, feature count and customer satisfaction.
      </Note>
    </Panel>
  );
}