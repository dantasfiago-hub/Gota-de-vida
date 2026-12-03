import { USE_SUPABASE } from './config';
import * as local from './dataService.local';
import * as remote from './dataService.supabase';

/** Escolhe a implementação: Supabase (com .env) ou modo demonstração local. A interface é a mesma. */
const impl: typeof local = USE_SUPABASE ? (remote as unknown as typeof local) : local;

export type { Announcement } from './dataService.local';

export const listHemocenters = impl.listHemocenters;
export const getHemocenter = impl.getHemocenter;
export const listCampaigns = impl.listCampaigns;
export const getCampaign = impl.getCampaign;
export const saveCampaign = impl.saveCampaign;
export const deleteCampaign = impl.deleteCampaign;
export const toggleInterest = impl.toggleInterest;
export const listInterestedNames = impl.listInterestedNames;
export const listAppointments = impl.listAppointments;
export const createAppointment = impl.createAppointment;
export const updateAppointmentStatus = impl.updateAppointmentStatus;
export const takenSlots = impl.takenSlots;
export const listDonations = impl.listDonations;
export const registerDonation = impl.registerDonation;
export const listExams = impl.listExams;
export const setExamRelease = impl.setExamRelease;
export const setExamValidation = impl.setExamValidation;
export const setExamProcessed = impl.setExamProcessed;
export const listNotifications = impl.listNotifications;
export const addNotification = impl.addNotification;
export const markNotificationRead = impl.markNotificationRead;
export const markAllRead = impl.markAllRead;
export const getAllNeeds = impl.getAllNeeds;
export const getNeeds = impl.getNeeds;
export const setNeed = impl.setNeed;
export const savePushToken = impl.savePushToken;
export const removePushToken = impl.removePushToken;
export const listAnnouncements = impl.listAnnouncements;
export const broadcastAnnouncement = impl.broadcastAnnouncement;
