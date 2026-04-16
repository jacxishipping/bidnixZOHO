import { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Image,
  Button,
  ScrollView,
  TextInput,
  Alert,
} from 'react-native';
import { useLocalSearchParams, Stack } from 'expo-router';
import { get, post, ApiError } from '../../lib/api';
import { useSocketEvent } from '../../lib/socket';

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
        <ActivityIndicator size="large" />
        <Text>Loading Lot...</Text>
      </View>
    );
  }

  if (error || !lot) {
    return (
      <View style={styles.centerContainer}>
        <Text style={styles.errorText}>{error || 'Lot not found.'}</Text>
        <Button title="Retry" onPress={fetchLot} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
      {/* Use Stack.Screen to dynamically set the header title */}
      <Stack.Screen options={{ title: lot.name }} />

      <Image source={{ uri: lot.imageUrl || 'https://via.placeholder.com/400' }} style={styles.image} />

      <View style={styles.detailsContainer}>
        <Text style={styles.title}>{lot.name}</Text>
        <Text style={styles.currentBid}>Current Bid: ${lot.currentBid.toLocaleString()}</Text>
        <Text style={styles.description}>{lot.description}</Text>

        <View style={styles.bidContainer}>
          <TextInput
            style={styles.bidInput}
            value={bidAmount}
            onChangeText={setBidAmount}
            placeholder="Your bid amount"
            keyboardType="numeric"
          />
          <Button title={isBidding ? 'Placing Bid...' : 'Place Bid'} onPress={handlePlaceBid} disabled={isBidding} />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f8f8',
  },
  contentContainer: {
    paddingBottom: 40,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  image: {
    width: '100%',
    height: 300,
  },
  detailsContainer: {
    padding: 20,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  currentBid: {
    fontSize: 20,
    color: '#444',
    marginBottom: 16,
  },
  description: {
    fontSize: 16,
    lineHeight: 24,
    color: '#666',
  },
  bidContainer: {
    marginTop: 30,
    padding: 20,
    backgroundColor: '#fff',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#eee',
  },
  bidInput: {
    height: 50,
    borderColor: '#ddd',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 15,
    fontSize: 18,
    marginBottom: 15,
  },
  errorText: {
    color: 'red',
    marginBottom: 10,
  },
});