// Posts the spam alert on the lock screen. Permission is asked once, when you connect your own wallet.
import * as Notifications from 'expo-notifications'

const CHANNEL = 'spam'

export async function askToAlert() {
  await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Spam alerts', importance: Notifications.AndroidImportance.HIGH })
  const { status } = await Notifications.getPermissionsAsync()
  if (status !== 'granted') await Notifications.requestPermissionsAsync()
}

export async function postAlert(a: { title: string; body: string }) {
  await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Spam alerts', importance: Notifications.AndroidImportance.HIGH })
  await Notifications.scheduleNotificationAsync({ content: { title: a.title, body: a.body }, trigger: { channelId: CHANNEL } })
}
