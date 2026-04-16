import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import AuctionWebView from '../components/AuctionWebView';
import { useAuthStore } from '../store/auth-store';

export default function LiveBiddingScreen() {
  const { user } = useAuthStore();
  const [biddingSession, setBiddingSession] = useState<{
    url: string;
    cookies: string;
    maxBidLimit: number;
  } | null>(null);
  
  const [loading, setLoading] = useState(true);

  // Instead of logging in with passwords, we fetch the broker's session token/cookies
  // from our backend API here and assign them to the webview securely.
  useEffect(() => {
    async function fetchSession() {
      try {
        setLoading(true);
        // Normally this would be a secure API call like:
        // const res = await fetch('https://api.jxbidding.com/v1/sessions/auction/copart');
        // const data = await res.json();
        
        // Mock Response data
        const mockData = {
          url: 'https://www.copart.com/login_success_redirect_url_for_webview',
          cookies: 'JSESSIONID=A1B2C3D4E5F6G7H8I9J0; auth_token=mock_auth_cookie_data;',
          maxBidLimit: user?.buyingPower || 15000, 
        };
        
        setBiddingSession(mockData);
      } catch (error) {
        console.error('Failed to fetch bidding session', error);
      } finally {
        setLoading(false);
      }
    }
    
    fetchSession();
  }, [user]);

  if (loading || !biddingSession) {
    return (
      <View style={styles.center}>
        <Text>Securing Auction Connection...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <AuctionWebView 
        url={biddingSession.url} 
        cookies={biddingSession.cookies}
        maxBidLimit={biddingSession.maxBidLimit}
        onBidWarning={(amount) => console.log(`Warned user on bid: ${amount}`)}
        onBidAllowed={(amount) => console.log(`Allowed user bid: ${amount}`)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  }
});
