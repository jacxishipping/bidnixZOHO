import { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Image,
  ScrollView,
  TextInput,
  Alert,
  TouchableOpacity,
} from 'react-native';
import { useLocalSearchParams, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { get, post, ApiError } from '../../lib/api';
import { useSocketEvent } from '../../lib/socket';
import Colors from '../../constants/colors';

// Re-using the Lot interface from the list screen.
export interface Lot {
  id: string;
  name: string;
  description: string;
  currentBid: number;
  imageUrl?: string;
}

// Define the structure for a real-time bid update.
interface BidUpdate {
  lotId: string;
  newBid: number;
}

export default function LotDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [lot, setLot] = useState<Lot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bidAmount, setBidAmount] = useState('');
  const [isBidding, setIsBidding] = useState(false);

  const fetchLot = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      // Use the 'get' function to fetch the specific lot by its ID.
      const fetchedLot = await get<Lot>(`/lots/${id}`);
      setLot(fetchedLot); // This will also be called by the socket update
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('An unexpected error occurred.');
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  // Handle real-time bid updates from the socket
  useSocketEvent<BidUpdate>('bid:update', (data) => {
    // Check if the update is for the lot we are currently viewing
    if (data.lotId === id && lot) {
      console.log(`Real-time bid update for lot ${id}: ${data.newBid}`);
      // Update the lot state with the new bid amount
      setLot((currentLot) => {
        if (!currentLot) return null;
        return { ...currentLot, currentBid: data.newBid };
      });
    }
  });

  const handlePlaceBid = async () => {
    if (!id || isBidding) return;

    const amount = parseFloat(bidAmount);
    if (isNaN(amount) || amount <= (lot?.currentBid ?? 0)) {
      Alert.alert('Invalid Bid', `Your bid must be higher than the current bid of $${lot?.currentBid.toLocaleString()}.`);
      return;
    }

    setIsBidding(true);
    try {
      // Use the 'post' function to submit the bid.
      await post(`/lots/${id}/bid`, { amount });
      Alert.alert('Success', 'Your bid has been placed!');
      // Refresh the lot data to show the new bid.
      await fetchLot();
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Could not place bid.';
      Alert.alert('Error', message);
    } finally {
      setIsBidding(false);
    }
  };

  useEffect(() => {
    fetchLot();
  }, [fetchLot]);

  // Effect to update the suggested bid amount when the lot data changes
  useEffect(() => {
    if (lot) {
      setBidAmount(String(lot.currentBid + 100));
    }
  }, [lot]);

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <View style={styles.feedbackCard}>
          <View style={styles.feedbackIconWrap}>
            <ActivityIndicator size="large" color={Colors.highlightSoft} />
          </View>
          <Text style={styles.feedbackTitle}>Loading lot</Text>
          <Text style={styles.feedbackText}>Pulling the latest pricing, notes, and bid state for this vehicle.</Text>
        </View>
      </View>
    );
  }

  if (error || !lot) {
    return (
      <View style={styles.centerContainer}>
        <View style={styles.feedbackCard}>
          <View style={styles.feedbackIconWrap}>
            <Ionicons name="alert-circle-outline" size={28} color={Colors.danger} />
          </View>
          <Text style={styles.feedbackTitle}>Lot unavailable</Text>
          <Text style={styles.errorText}>{error || 'Lot not found.'}</Text>
          <TouchableOpacity style={styles.primaryButton} onPress={fetchLot}>
            <Text style={styles.primaryButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
      {/* Use Stack.Screen to dynamically set the header title */}
      <Stack.Screen options={{ title: lot.name }} />

      <Image source={{ uri: lot.imageUrl || 'https://via.placeholder.com/400' }} style={styles.image} />

      <View style={styles.detailsContainer}>
        <View style={styles.heroCard}>
          <Text style={styles.eyebrow}>Live lot detail</Text>
          <Text style={styles.title}>{lot.name}</Text>
          <Text style={styles.currentBid}>Current Bid: ${lot.currentBid.toLocaleString()}</Text>
          <Text style={styles.description}>{lot.description}</Text>
        </View>

        <View style={styles.bidContainer}>
          <Text style={styles.bidTitle}>Place your next bid</Text>
          <Text style={styles.bidSubtitle}>Enter a value above the current bid. Real-time updates will refresh the lot automatically.</Text>
          <TextInput
            style={styles.bidInput}
            value={bidAmount}
            onChangeText={setBidAmount}
            placeholder="Your bid amount"
            placeholderTextColor={Colors.textMuted}
            keyboardType="numeric"
          />
          <TouchableOpacity style={[styles.primaryButton, isBidding && styles.primaryButtonDisabled]} onPress={handlePlaceBid} disabled={isBidding}>
            <Text style={styles.primaryButtonText}>{isBidding ? 'Placing Bid…' : 'Place Bid'}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  contentContainer: {
    paddingBottom: 48,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
    padding: 20,
  },
  image: {
    width: '100%',
    height: 280,
    backgroundColor: Colors.surfaceRaised,
  },
  detailsContainer: {
    padding: 20,
    gap: 16,
  },
  heroCard: {
    backgroundColor: Colors.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 20,
    gap: 8,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  eyebrow: {
    fontSize: 11,
    color: Colors.highlightSoft,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    fontWeight: '700',
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: Colors.textPrimary,
    letterSpacing: -0.4,
  },
  currentBid: {
    fontSize: 20,
    color: Colors.textPrimary,
    fontWeight: '700',
  },
  description: {
    fontSize: 14,
    lineHeight: 22,
    color: Colors.textSecondary,
  },
  bidContainer: {
    padding: 20,
    backgroundColor: Colors.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 12,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  bidTitle: {
    fontSize: 18,
    color: Colors.textPrimary,
    fontWeight: '800',
  },
  bidSubtitle: {
    fontSize: 13,
    lineHeight: 19,
    color: Colors.textSecondary,
  },
  bidInput: {
    height: 50,
    backgroundColor: Colors.inputBg,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 15,
    fontSize: 16,
    color: Colors.textPrimary,
  },
  errorText: {
    color: Colors.textSecondary,
    marginBottom: 2,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  feedbackCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: Colors.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 22,
    alignItems: 'center',
    gap: 12,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  feedbackIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  feedbackTitle: {
    fontSize: 20,
    color: Colors.textPrimary,
    fontWeight: '800',
  },
  feedbackText: {
    color: Colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  primaryButton: {
    backgroundColor: Colors.textPrimary,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonDisabled: {
    opacity: 0.45,
  },
  primaryButtonText: {
    color: Colors.textInverse,
    fontSize: 14,
    fontWeight: '700',
  },
});