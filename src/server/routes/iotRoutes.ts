import crypto from 'crypto';
import { Router } from 'express';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  departments,
  iotDevices,
  municipalOffices,
  services,
  tokens,
} from '../../db/schema.ts';
import { ensureDatabaseSeeded } from '../seed.ts';
import { toIstDateString } from '../reminderService.ts';

const router = Router();

async function authenticateIotDevice(deviceCode: string, deviceKey: string) {
  const [device] = await db
    .select()
    .from(iotDevices)
    .where(eq(iotDevices.deviceCode, deviceCode))
    .limit(1);
  if (!device) return null;

  const submittedHash = crypto.createHash('sha256').update(deviceKey).digest('hex');
  const expectedBuf = Buffer.from(device.apiKeyHash, 'hex');
  const submittedBuf = Buffer.from(submittedHash, 'hex');
  if (expectedBuf.length !== submittedBuf.length || !crypto.timingSafeEqual(expectedBuf, submittedBuf)) {
    return null;
  }
  return device;
}

// Hardware ESP32 heartbeat endpoint
router.post('/heartbeat', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const deviceCode = String(req.headers['x-device-code'] || '');
    const deviceKey = String(req.headers['x-device-key'] || '');
    if (!deviceCode || !deviceKey) {
      return res.status(401).json({ error: 'Missing X-Device-Code or X-Device-Key headers.' });
    }

    const device = await authenticateIotDevice(deviceCode, deviceKey);
    if (!device) {
      return res.status(401).json({ error: 'Invalid ESP32 device credentials.' });
    }

    await db
      .update(iotDevices)
      .set({
        status: 'online',
        mode: 'hardware',
        lastHeartbeatAt: new Date(),
        firmwareVersion: typeof req.body?.firmwareVersion === 'string' ? req.body.firmwareVersion : device.firmwareVersion,
      })
      .where(eq(iotDevices.id, device.id));

    res.json({
      ok: true,
      deviceCode: device.deviceCode,
      lastTokenDisplayed: device.lastTokenDisplayed,
      lastCounterDisplayed: device.lastCounterDisplayed,
      lastAnnouncementText: device.lastAnnouncementText,
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    console.error('IoT heartbeat error:', err);
    res.status(500).json({ error: 'Heartbeat failed.' });
  }
});

// Hardware ESP32 current serving token polling endpoint
router.get('/current-token', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const deviceCode = String(req.headers['x-device-code'] || '');
    const deviceKey = String(req.headers['x-device-key'] || '');
    if (!deviceCode || !deviceKey) {
      return res.status(401).json({ error: 'Missing X-Device-Code or X-Device-Key headers.' });
    }

    const device = await authenticateIotDevice(deviceCode, deviceKey);
    if (!device) {
      return res.status(401).json({ error: 'Invalid ESP32 device credentials.' });
    }

    const todayStr = toIstDateString(new Date());
    const servingConditions = [
      eq(tokens.officeId, device.officeId),
      eq(tokens.tokenDate, todayStr),
      eq(tokens.status, 'serving'),
    ];
    if (device.departmentId) {
      servingConditions.push(eq(tokens.departmentId, device.departmentId));
    }

    const [latestServing] = await db
      .select({
        token: tokens,
        service: services,
        department: departments,
        office: municipalOffices,
      })
      .from(tokens)
      .innerJoin(services, eq(tokens.serviceId, services.id))
      .innerJoin(departments, eq(tokens.departmentId, departments.id))
      .innerJoin(municipalOffices, eq(tokens.officeId, municipalOffices.id))
      .where(and(...servingConditions))
      .orderBy(desc(tokens.calledAt))
      .limit(1);

    const waitingConditions = [
      eq(tokens.officeId, device.officeId),
      eq(tokens.tokenDate, todayStr),
      inArray(tokens.status, ['waiting', 'confirmed', 'booked']),
    ];
    if (device.departmentId) {
      waitingConditions.push(eq(tokens.departmentId, device.departmentId));
    }

    const [nextWaiting] = await db
      .select({ tokenNumber: tokens.tokenNumber })
      .from(tokens)
      .where(and(...waitingConditions))
      .orderBy(desc(tokens.priorityScore), asc(tokens.queueOrder))
      .limit(1);

    const nextToken = nextWaiting?.tokenNumber || null;

    if (!latestServing) {
      await db
        .update(iotDevices)
        .set({
          lastHeartbeatAt: new Date(),
          status: 'online',
          lastTokenDisplayed: 'No Active Token',
          lastCounterDisplayed: '--',
          lastAnnouncementText: '',
        })
        .where(eq(iotDevices.id, device.id));

      return res.json({
        active: false,
        shouldAnnounce: false,
        tokenNumber: 'No Active Token',
        displayText: 'No Active Token',
        counterNumber: '--',
        nextToken,
        announcementEn: '',
        announcementKn: '',
      });
    }

    const counter = latestServing.token.counterNumber || 'Counter 1';
    const announcementEn = `Token number ${latestServing.token.tokenNumber}, please proceed to ${counter}.`;
    const announcementKn = `ಟೋಕನ್ ಸಂಖ್ಯೆ ${latestServing.token.tokenNumber}, ದಯವಿಟ್ಟು ${counter} ಗೆ ಬನ್ನಿ.`;

    await db
      .update(iotDevices)
      .set({
        lastHeartbeatAt: new Date(),
        status: 'online',
        lastTokenDisplayed: latestServing.token.tokenNumber,
        lastCounterDisplayed: counter,
        lastAnnouncementText: announcementEn,
      })
      .where(eq(iotDevices.id, device.id));

    res.json({
      active: true,
      shouldAnnounce: true,
      tokenNumber: latestServing.token.tokenNumber,
      displayText: latestServing.token.tokenNumber,
      counterNumber: counter,
      nextToken,
      serviceNameEn: latestServing.service.nameEn,
      serviceNameKn: latestServing.service.nameKn,
      departmentNameEn: latestServing.department.nameEn,
      officeName: latestServing.office.nameEn,
      calledAt: latestServing.token.calledAt,
      announcementEn,
      announcementKn,
    });
  } catch (err) {
    console.error('IoT current token error:', err);
    res.status(500).json({ error: 'Unable to fetch active token for device.' });
  }
});

export default router;
