import { useApp } from '../../store/appStore';
import { AD_CHANNELS, type AdChannelId } from '../../sim/mobileApp';
import { fmtMoney, fmtNumber } from '../../sim/geo';
import { Panel, Card, KV, Btn, Badge, Note, Stat, Field, NumInput, Select } from '../ui';
import { useState, useMemo } from 'react';

export default function AdvertisingPanel() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const toast = useApp((s) => s.toast);
  void revision;
  if (!world) return null;

  const player = world.operators.find((o) => o.id === world.companyId)!;
  const campaigns = player.adCampaigns ?? [];

  const [newChannel, setNewChannel] = useState<AdChannelId>('online');
  const [newBudget, setNewBudget] = useState(10000);
  const [newTarget, setNewTarget] = useState<'all' | 'budget' | 'premium' | 'heavy' | 'light' | 'rural' | 'business' | 'student'>('all');
  const [newDuration, setNewDuration] = useState(6);

  const activeCampaigns = campaigns.filter(c => c.active);
  const totalMonthlyBudget = activeCampaigns.reduce((s, c) => s + c.monthlyBudget, 0);
  const totalImpressions = activeCampaigns.reduce((s, c) => s + c.impressions, 0);
  const totalConversions = activeCampaigns.reduce((s, c) => s + c.conversions, 0);
  const totalBrandAwareness = activeCampaigns.reduce((s, c) => s + c.brandAwareness, 0);

  const startCampaign = () => {
    const channel = AD_CHANNELS[newChannel];
    if (newBudget < channel.minBudget) {
      toast(`Minimum budget for ${channel.name} is ${fmtMoney(channel.minBudget)}`, 'error');
      return;
    }
    // The monthly budget is charged by the simulation each month (engine.monthlyEconomy).
    // Only check here that the operator can cover its next monthly charge.
    if (!world.settings.creativeMode && player.cash < newBudget) {
      toast('Insufficient funds for the first monthly charge', 'error');
      return;
    }

    const newCampaign = {
      id: 'ad-' + Date.now(),
      operatorId: player.id,
      name: `${channel.name} Campaign ${activeCampaigns.length + 1}`,
      channel: newChannel,
      targetSegment: newTarget,
      monthlyBudget: newBudget,
      startMonth: world.monthIndex,
      endMonth: world.monthIndex + newDuration,
      active: true,
      impressions: 0,
      clicks: 0,
      conversions: 0,
      brandAwareness: 0,
    };

    if (!player.adCampaigns) player.adCampaigns = [];
    player.adCampaigns.push(newCampaign);

    toast(`${channel.name} campaign started!`, 'success');
    useApp.getState().bump(true);
  };

  const stopCampaign = (id: string) => {
    const idx = campaigns.findIndex(c => c.id === id);
    if (idx === -1) return;
    campaigns[idx].active = false;
    toast('Campaign stopped', 'info');
    useApp.getState().bump(true);
  };

  return (
    <Panel title="Advertising & Marketing" subtitle="Run campaigns to acquire subscribers and build brand awareness">
      {/* Overview */}
      <Card title="Campaign Performance">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Stat label="Active Campaigns" value={activeCampaigns.length} />
          <Stat label="Monthly Spend" value={fmtMoney(totalMonthlyBudget)} />
          <Stat label="Impressions" value={fmtNumber(Math.round(totalImpressions))} sub="cumulative, active campaigns" />
          <Stat label="New Subscribers" value={fmtNumber(Math.round(totalConversions))} sub="attributed" />
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Badge tone="accent">Brand Awareness: {Math.round(totalBrandAwareness)}%</Badge>
          <Badge>Acquisition Boost: +{Math.round((player.adAcquisitionBoost ?? 0) * 10000) / 100}%</Badge>
          <Badge tone={totalBrandAwareness > 50 ? 'good' : 'accent'}>Brand Boost: +{Math.round((player.adBrandBoost ?? 0) * 100) / 100} pts</Badge>
        </div>
      </Card>

      {/* Active Campaigns */}
      <Card title="Active Campaigns">
        {activeCampaigns.length === 0 ? (
          <p className="text-[11px] text-slate-500">No active campaigns. Start one below.</p>
        ) : (
          <div className="space-y-1.5">
            {activeCampaigns.map((c) => {
              const channel = AD_CHANNELS[c.channel];
              return (
                <div key={c.id} className="rounded border border-slate-800 bg-slate-900/40 p-2 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-slate-100 truncate">{c.name}</span>
                      <Badge tone="accent">{channel.name}</Badge>
                      <Badge>{c.targetSegment === 'all' ? 'All Segments' : c.targetSegment}</Badge>
                    </div>
                    <div className="flex items-center gap-3 text-[10px] text-slate-500 mt-0.5">
                      <span>Budget: {fmtMoney(c.monthlyBudget)}/mo</span>
                      <span>Impressions: {fmtNumber(Math.round(c.impressions))}</span>
                      <span>Conversions: {fmtNumber(Math.round(c.conversions))}</span>
                      <span>Brand: {Math.round(c.brandAwareness)}%</span>
                      <span>Ends: Month {c.endMonth}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Btn tone="danger" onClick={() => stopCampaign(c.id)}>Stop</Btn>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Start New Campaign */}
      <Card title="Launch New Campaign">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 mb-3">
          <Field label="Channel">
            <Select value={newChannel} onChange={(e) => setNewChannel(e.target.value as AdChannelId)}>
              {Object.entries(AD_CHANNELS).map(([id, ch]) => (
                <option key={id} value={id}>{ch.name} (CPM €{Math.round(ch.costPerImpression * 1000)})</option>
              ))}
            </Select>
          </Field>
          <Field label="Monthly Budget">
            <NumInput value={newBudget} min={1000} max={1000000} step={1000} onChange={setNewBudget} />
          </Field>
          <Field label="Target Segment">
            <Select value={newTarget} onChange={(e) => setNewTarget(e.target.value as any)}>
              <option value="all">All Segments</option>
              <option value="budget">Budget</option>
              <option value="premium">Premium</option>
              <option value="heavy">Heavy Data</option>
              <option value="light">Light User</option>
              <option value="rural">Rural</option>
              <option value="business">Business</option>
              <option value="student">Student</option>
            </Select>
          </Field>
          <Field label="Duration (months)">
            <NumInput value={newDuration} min={1} max={24} step={1} onChange={setNewDuration} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-2 text-[10px] text-slate-500">
          <div>
            <strong>Estimated Impressions:</strong> {fmtNumber(Math.round(newBudget / AD_CHANNELS[newChannel].costPerImpression))}
          </div>
          <div>
            <strong>Estimated Conversions:</strong> {fmtNumber(Math.round((newBudget / AD_CHANNELS[newChannel].costPerImpression) * AD_CHANNELS[newChannel].conversionRate))}
          </div>
        </div>
        <Btn tone="primary" onClick={startCampaign} disabled={!world.settings.creativeMode && player.cash < newBudget}>
          Launch Campaign ({fmtMoney(newBudget)}/mo)
        </Btn>
      </Card>

      <Note tone="info">
        <strong>Channels:</strong> TV (broad reach, high brand), Radio (local, cheaper), Online (targeted, measurable), 
        Social (viral, younger demo), Outdoor (urban visibility), Sponsorship (premium brand).
        <br/>Each channel has different CPM, conversion rates, and brand awareness impact.
        Campaigns charge their monthly budget each month and auto-expire. Minimum budgets apply per channel.
        Targeted campaigns give the full acquisition boost to the selected segment (other segments get 25%).
      </Note>
    </Panel>
  );
}